from flask import Flask, jsonify, request
from werkzeug.security import generate_password_hash, check_password_hash
from flask_sqlalchemy import SQLAlchemy
from flask_cors import CORS
from sqlalchemy import URL, text
from sqlalchemy.exc import IntegrityError
from datetime import datetime, date
import os
import secrets
from time import monotonic
from threading import Lock
from collections import deque
from math import ceil
from pathlib import Path
from itsdangerous import URLSafeTimedSerializer, BadSignature
from flask import g

app = Flask(__name__)
CORS(app, origins=["http://localhost:5173", "http://127.0.0.1:5173"])
# Persistent local signing key; never commit this file to Git.
key_path = Path(__file__).with_name('.carequeue-secret')
if not key_path.exists():
    key_path.touch(mode=0o600)
    key_path.write_text(secrets.token_hex(32))
signer = URLSafeTimedSerializer(key_path.read_text().strip(), salt='carequeue-auth')

@app.before_request
def authenticate():
    if request.method == 'OPTIONS' or request.endpoint in ('home', 'test_db', 'login', 'register', 'static'):
        return
    header = request.headers.get('Authorization', '')
    if not header.startswith('Bearer '):
        return jsonify(error='Please log in first.'), 401
    try:
        g.account = signer.loads(header[7:], max_age=3600)
    except BadSignature:
        return jsonify(error='Session expired. Please log in again.'), 401
    model = {'patient': Patient, 'doctor': Doctor, 'admin': Admin}.get(g.account['role'])
    account = db.session.get(model, g.account['id']) if model else None
    if not account or (g.account['role'] == 'doctor' and not account.active):
        return jsonify(error='Account not found.'), 401

def allowed(role, account_id=None):
    return g.account['role'] == role and (account_id is None or g.account['id'] == account_id)

def token_for(account, role):
    return signer.dumps({'id': account.id, 'role': role})
app.config['SQLALCHEMY_DATABASE_URI'] = URL.create('mysql+pymysql', username='carequeue_user', password=os.getenv('CAREQUEUE_DB_PASSWORD', 'Queue123'), host='127.0.0.1', database='carequeue')
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
db = SQLAlchemy(app)

class Patient(db.Model):
    __tablename__ = 'patients'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    phone = db.Column(db.String(30))
    password = db.Column(db.String(255), nullable=False)

class Doctor(db.Model):
    __tablename__ = 'doctors'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password = db.Column(db.String(255), nullable=False)
    specialization = db.Column(db.String(100))
    active = db.Column(db.Boolean, nullable=False, default=True, server_default=text('1'))

class Admin(db.Model):
    __tablename__ = 'admins'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password = db.Column(db.String(255), nullable=False)

class Appointment(db.Model):
    __tablename__ = 'appointments'
    id = db.Column(db.Integer, primary_key=True)
    patient_id = db.Column(db.Integer, db.ForeignKey('patients.id'), nullable=False)
    doctor_id = db.Column(db.Integer, db.ForeignKey('doctors.id'), nullable=False)
    appointment_date = db.Column(db.Date, nullable=False)
    appointment_time = db.Column(db.String(20), nullable=False)
    status = db.Column(db.String(30), default='Pending')
    patient = db.relationship('Patient')
    doctor = db.relationship('Doctor')

class QueueEntry(db.Model):
    __tablename__ = 'queue_entries'
    id = db.Column(db.Integer, primary_key=True)
    appointment_id = db.Column(db.Integer, db.ForeignKey('appointments.id'), unique=True, nullable=False)
    doctor_id = db.Column(db.Integer, db.ForeignKey('doctors.id'), nullable=False)
    queue_date = db.Column(db.Date, nullable=False)
    number = db.Column(db.Integer, nullable=False)
    status = db.Column(db.String(30), nullable=False, default='Waiting')
    appointment = db.relationship('Appointment')
    __table_args__ = (db.UniqueConstraint('doctor_id', 'queue_date', 'number'),)

def error(message, code=400):
    db.session.rollback()
    return jsonify(error=message), code

def body():
    return request.get_json(silent=True) or {}

def account_data(account, role):
    return dict(id=account.id, name=account.name, email=account.email, role=role)

@app.errorhandler(500)
def server_error(e):
    db.session.rollback()
    return jsonify(error='Server error. Check the Flask terminal.'), 500

@app.route('/')
def home():
    return jsonify(message='CareQueue backend is running!')

@app.route('/test-db')
def test_db():
    db.session.execute(text('SELECT 1'))
    return jsonify(message='MySQL database connected successfully!')

@app.route('/create-tables')
def create_tables():
    if not allowed("admin"): return error("Access denied.", 403)
    db.create_all()
    return jsonify(message='All database tables are ready!')

@app.post('/register')
def register():
    data = body()
    name = data.get('name', '').strip()
    email = data.get('email', '').strip().lower()
    password = data.get('password', '')
    if not all([name, email, password]):
        return error('Name, email and password are required.')
    if Patient.query.filter_by(email=email).first():
        return error('An account with this email already exists.', 409)
    patient = Patient(name=name, email=email, phone=data.get('phone', ''), password=generate_password_hash(password))
    db.session.add(patient)
    db.session.commit()
    return jsonify(message='Patient registered successfully!', user=account_data(patient, 'patient'), token=token_for(patient, 'patient')), 201

# Local prototype login rate limiter (shared across account roles).
login_attempts = {}
login_lock = Lock()
LOGIN_WINDOW = 60
LOGIN_LIMIT = 5

@app.post('/login')
def login():
    data = body()
    role = data.get('role', 'patient')
    email = data.get('email', '')
    password = data.get('password', '')
    if not all(isinstance(v, str) for v in (role, email, password)):
        return error('Invalid login details.')
    role = role.strip().lower()
    model = {'patient': Patient, 'doctor': Doctor, 'admin': Admin}.get(role)
    if model is None:
        return error('Invalid account type.')
    ip = request.remote_addr or 'unknown'
    with login_lock:
        now = monotonic()
        for key, attempts in list(login_attempts.items()):
            while attempts and now - attempts[0] >= LOGIN_WINDOW:
                attempts.popleft()
            if not attempts:
                del login_attempts[key]
        attempts = login_attempts.setdefault(ip, deque())
        if len(attempts) >= LOGIN_LIMIT:
            retry = max(1, ceil(LOGIN_WINDOW - (now - attempts[0])))
            return jsonify(error=f'Too many failed login attempts. Try again in {retry} seconds.'), 429, {'Retry-After': str(retry)}
        account = model.query.filter_by(email=email.strip().lower()).first()
        if not account or not check_password_hash(account.password, password) or (role == 'doctor' and not account.active):
            attempts.append(monotonic())
            return error('Incorrect email or password.', 401)
        return jsonify(message='Login successful!', user=account_data(account, role), token=token_for(account, role))

@app.get('/doctors')
def doctors():
    return jsonify([dict(id=d.id, name=d.name, specialization=d.specialization, specialty=d.specialization, available=d.active, **({"email": d.email} if allowed("admin") else {})) for d in Doctor.query.order_by(Doctor.name).all() if d.active or allowed("admin")])

@app.post('/doctors')
def add_doctor():
    if not allowed('admin'):
        return error('Access denied.', 403)
    data = body()
    fields = [data.get(k) for k in ('name', 'email', 'specialization', 'password')]
    if not all(isinstance(v, str) and v.strip() for v in fields):
        return error('All doctor details are required.')
    name, email, specialization, password = fields
    name, email, specialization = name.strip(), email.strip().lower(), specialization.strip()
    if len(name) > 100 or len(email) > 120 or len(specialization) > 100 or '@' not in email or len(password) < 8 or len(password) > 128:
        return error('Enter valid details and a password of 8–128 characters.')
    if Doctor.query.filter_by(email=email).first():
        return error('A doctor with this email already exists.', 409)
    doctor = Doctor(name=name, email=email, specialization=specialization, password=generate_password_hash(password))
    db.session.add(doctor)
    try:
        db.session.commit()
    except IntegrityError:
        return error('A doctor with this email already exists.', 409)
    return jsonify(message='Doctor added successfully!'), 201

@app.put('/doctors/<int:doctor_id>')
def edit_doctor(doctor_id):
    if not allowed('admin'):
        return error('Access denied.', 403)
    data = body()
    fields = [data.get(k) for k in ('name', 'email', 'specialization')]
    if not all(isinstance(v, str) and v.strip() for v in fields):
        return error('All doctor details are required.')
    name, email, specialization = [v.strip() for v in fields]
    email = email.lower()
    if len(name) > 100 or len(email) > 120 or len(specialization) > 100 or '@' not in email:
        return error('Enter valid doctor details.')
    doctor = lock_doctor(doctor_id)
    if not doctor:
        return error('Doctor not found.', 404)
    if Doctor.query.filter(Doctor.email == email, Doctor.id != doctor_id).first():
        return error('A doctor with this email already exists.', 409)
    doctor.name, doctor.email, doctor.specialization = name, email, specialization
    try:
        db.session.commit()
    except IntegrityError:
        return error('A doctor with this email already exists.', 409)
    return jsonify(message='Doctor updated successfully!')

@app.put('/doctors/<int:doctor_id>/active')
def doctor_active(doctor_id):
    if not allowed('admin'):
        return error('Access denied.', 403)
    active = body().get('active')
    if not isinstance(active, bool):
        return error('Invalid account status.')
    doctor = lock_doctor(doctor_id)
    if not doctor:
        return error('Doctor not found.', 404)
    if not active and Appointment.query.filter(
        Appointment.doctor_id == doctor_id,
        Appointment.status.notin_(['Completed', 'Cancelled'])
    ).with_for_update().first():
        return error('Complete or cancel open appointments before deactivating this doctor.', 409)
    doctor.active = active
    db.session.commit()
    return jsonify(message='Doctor reactivated.' if active else 'Doctor deactivated.')

@app.put('/doctors/<int:doctor_id>/password')
def reset_doctor_password(doctor_id):
    if not allowed('admin'):
        return error('Access denied.', 403)
    password = body().get('password')
    if not isinstance(password, str) or not 8 <= len(password) <= 128:
        return error('Password must contain 8–128 characters.')
    doctor = lock_doctor(doctor_id)
    if not doctor:
        return error('Doctor not found.', 404)
    doctor.password = generate_password_hash(password)
    db.session.commit()
    return jsonify(message='Doctor password reset successfully.')

@app.get('/profile')
def get_profile():
    role = g.account['role']
    account = db.session.get({'patient': Patient, 'doctor': Doctor, 'admin': Admin}[role], g.account['id'])
    data = account_data(account, role)
    if role == 'patient':
        data['phone'] = account.phone or ''
    return jsonify(data)

@app.put('/profile')
def update_profile():
    if not allowed('patient'):
        return error('Access denied.', 403)
    data = body()
    name, phone = data.get('name'), data.get('phone', '')
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 100 or not isinstance(phone, str) or len(phone.strip()) > 30:
        return error('Enter a valid name and phone number.')
    account = db.session.get(Patient, g.account['id'])
    account.name, account.phone = name.strip(), phone.strip()
    db.session.commit()
    return jsonify(**account_data(account, 'patient'), phone=account.phone)

@app.put('/profile/password')
def change_own_password():
    role = g.account['role']
    model = {'patient': Patient, 'doctor': Doctor, 'admin': Admin}[role]
    account = model.query.filter_by(id=g.account['id']).with_for_update().first()
    data = body()
    current, new = data.get('current_password'), data.get('new_password')
    if not isinstance(current, str) or not check_password_hash(account.password, current):
        return error('Current password is incorrect.')
    if not isinstance(new, str) or not 8 <= len(new) <= 128:
        return error('New password must contain 8–128 characters.')
    account.password = generate_password_hash(new)
    db.session.commit()
    return jsonify(message='Password changed successfully.')

@app.get('/patients')
def patients():
    if not allowed('admin'):
        return error('Access denied.', 403)
    return jsonify([dict(id=p.id, name=p.name, email=p.email, phone=p.phone) for p in Patient.query.order_by(Patient.name).all()])

def lock_doctor(id):
    return Doctor.query.filter_by(id=id).with_for_update().first()

def locked_appointment(id):
    a = db.session.get(Appointment, id)
    if a:
        lock_doctor(a.doctor_id)
        return Appointment.query.filter_by(id=id).populate_existing().with_for_update().first()

@app.post('/appointments')
def book():
    data = body()
    try:
        pid, did = int(data['patient_id']), int(data['doctor_id'])
        day = date.fromisoformat(data['appointment_date'])
        time = datetime.strptime(data['appointment_time'], '%H:%M').time()
    except (ValueError, TypeError, KeyError):
        return error('Invalid appointment details.')
    if not allowed("patient", pid): return error("Access denied.", 403)
    if datetime.combine(day, time) <= datetime.now():
        return error('You cannot book an appointment in the past.')
    doctor = lock_doctor(did)
    if not db.session.get(Patient, pid) or not doctor or not doctor.active:
        return error('Patient or doctor not found.', 404)
    slot = time.strftime('%H:%M')
    if Appointment.query.filter(Appointment.doctor_id == did, Appointment.appointment_date == day, Appointment.appointment_time == slot, Appointment.status != 'Cancelled').with_for_update().first():
        return error('This time slot is already booked.', 409)
    a = Appointment(patient_id=pid, doctor_id=did, appointment_date=day, appointment_time=slot, status='Confirmed')
    db.session.add(a)
    db.session.commit()
    return jsonify(message='Appointment booked successfully!', appointment_id=a.id), 201

def appointment_data(a):
    return dict(id=a.id, patient_id=a.patient_id, doctor_id=a.doctor_id, patient=a.patient.name, doctor=a.doctor.name, date=a.appointment_date.isoformat(), time=a.appointment_time, status=a.status)

@app.get('/appointments')
@app.get('/appointments/<role>/<int:account_id>')
def appointments(role=None, account_id=None):
    if not allowed("admin") and (role not in ("patient", "doctor") or not allowed(role, account_id)):
        return error("Access denied.", 403)
    query = Appointment.query
    if role == 'patient': query = query.filter_by(patient_id=account_id)
    elif role == 'doctor': query = query.filter_by(doctor_id=account_id)
    elif role is not None: return error('Invalid role.')
    return jsonify([appointment_data(a) for a in query.order_by(Appointment.appointment_date, Appointment.appointment_time).all()])

@app.put('/appointments/<int:id>/cancel')
@app.put('/appointments/<int:id>/status')
def update_appointment(id):
    status = 'Cancelled' if request.path.endswith('/cancel') else body().get('status')
    a = locked_appointment(id)
    if not a: return error('Appointment not found.', 404)
    if not (allowed('admin') or allowed('doctor', a.doctor_id) or (allowed('patient', a.patient_id) and status == 'Cancelled')):
        return error('Access denied.', 403)
    if a.status in ('Completed', 'Cancelled'): return error('Appointment already closed.')
    if status not in ('Pending', 'Confirmed', 'Completed', 'Cancelled'): return error('Use queue controls for check-in and consultation.')
    q = QueueEntry.query.filter_by(appointment_id=id).with_for_update().first()
    if q and status not in ('Completed', 'Cancelled'): return error('Appointment already checked in.')
    a.status = status
    if q: q.status = status
    db.session.commit()
    return jsonify(message='Appointment updated.')

@app.post('/queue/join')
def join_queue():
    data = body()
    a = locked_appointment(data.get('appointment_id'))
    if not a or a.patient_id != data.get('patient_id'): return error('Appointment not found.', 404)
    if not allowed('patient', a.patient_id): return error('Access denied.', 403)
    if a.appointment_date != date.today(): return error('Check-in is available on your appointment date only.')
    if QueueEntry.query.filter_by(appointment_id=a.id).with_for_update().first(): return error('Already checked in.', 409)
    if a.status != 'Confirmed': return error('Only confirmed appointments can check in.')
    last = QueueEntry.query.filter_by(doctor_id=a.doctor_id, queue_date=a.appointment_date).order_by(QueueEntry.number.desc()).with_for_update().first()
    q = QueueEntry(appointment_id=a.id, doctor_id=a.doctor_id, queue_date=a.appointment_date, number=last.number+1 if last else 1, status='Waiting')
    a.status = 'Checked In'
    db.session.add(q)
    db.session.commit()
    return jsonify(message='Checked in successfully!', number=q.number), 201

@app.get('/queue')
@app.get('/queue/<role>/<int:account_id>')
def queue_list(role=None, account_id=None):
    if not allowed("admin") and (role not in ("patient", "doctor") or not allowed(role, account_id)):
        return error("Access denied.", 403)
    entries = QueueEntry.query.order_by(QueueEntry.queue_date, QueueEntry.number).all()
    result = []
    for q in entries:
        a = q.appointment
        if role == 'patient' and a.patient_id != account_id: continue
        if role == 'doctor' and a.doctor_id != account_id: continue
        if role not in (None, 'patient', 'doctor'): return error('Invalid role.')
        ahead = sum(1 for x in entries if x.doctor_id == q.doctor_id and x.queue_date == q.queue_date and x.number < q.number and x.status in ('Waiting', 'Called', 'In Progress'))
        result.append(dict(id=q.id, appointment_id=a.id, patient_id=a.patient_id, doctor_id=a.doctor_id, patient=a.patient.name, doctor=a.doctor.name, date=q.queue_date.isoformat(), number=q.number, status=q.status, ahead=ahead))
    return jsonify(result)

@app.post('/queue/doctor/<int:doctor_id>/next')
def call_next(doctor_id):
    if not allowed("doctor", doctor_id): return error("Access denied.", 403)
    if not lock_doctor(doctor_id): return error('Doctor not found.', 404)
    query = QueueEntry.query.filter_by(doctor_id=doctor_id, queue_date=date.today())
    if query.filter(QueueEntry.status.in_(['Called', 'In Progress'])).with_for_update().first(): return error('Finish the current patient first.', 409)
    q = query.filter_by(status='Waiting').order_by(QueueEntry.number).with_for_update().first()
    if not q: return error('No waiting patients.')
    q.status = 'Called'
    db.session.commit()
    return jsonify(message='Next patient called.')

@app.put('/queue/<int:id>/status')
def queue_status(id):
    data = body()
    q = db.session.get(QueueEntry, id)
    if not q or q.doctor_id != data.get('doctor_id'): return error('Queue entry not found.', 404)
    if not allowed("doctor", q.doctor_id): return error("Access denied.", 403)
    lock_doctor(q.doctor_id)
    q = QueueEntry.query.filter_by(id=id).populate_existing().with_for_update().first()
    status = data.get('status')
    if (q.status, status) not in [('Called', 'In Progress'), ('In Progress', 'Completed')]: return error('Invalid queue transition.')
    q.status = status
    q.appointment.status = status
    db.session.commit()
    return jsonify(message='Queue updated.')

if __name__ == '__main__':
    app.run(debug=True, port=5001)
