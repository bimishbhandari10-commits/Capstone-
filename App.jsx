
import { useState, useEffect } from "react";
import "./App.css";

const API = "http://127.0.0.1:5001";

function App() {
  const [profile, setProfile] = useState(null);
  const [ownPassword, setOwnPassword] = useState({current: "", next: "", confirm: ""});
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [page, setPage] = useState("home");
  const [role, setRole] = useState("patient");
  const [user, setUser] = useState(null);
  const [appointmentSearch, setAppointmentSearch] = useState("");
  const [appointmentStatus, setAppointmentStatus] = useState("");
  const [appointmentDate, setAppointmentDate] = useState("");
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [queue, setQueue] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const [resetDoctor, setResetDoctor] = useState(null);
  const [newPassword, setNewPassword] = useState("");
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [newDoctor, setNewDoctor] = useState({ name: "", email: "", specialization: "", password: "" });
  const [login, setLogin] = useState({ email: "", password: "" });
  const [register, setRegister] = useState({
    name: "", email: "", password: "", phone: ""
  });
  const [booking, setBooking] = useState({
    doctor: "", date: "", time: ""
  });

  const notify = (text) => {
    setMessage(text);
    window.clearTimeout(window.notificationTimer);
    window.notificationTimer = window.setTimeout(() => {
      setMessage("");
    }, 3000);
  };

  const go = (nextPage) => {
    setMessage("");
    setPage(nextPage);
  };

  const api = async (path, options = {}) => {
    const response = await fetch(API + path, { ...options, headers: { ...options.headers, Authorization: `Bearer ${user?.token || ""}` } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
  };

  const appointmentPath = (account) => account.role === "admin"
    ? "/appointments"
    : `/appointments/${account.role}/${account.id}`;

  const queuePath = (account) => account.role === "admin"
    ? "/queue" : `/queue/${account.role}/${account.id}`;

  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split("T")[0];

  useEffect(() => {
    if (!user) return;
    let active = true;
    let timer;
    const load = async () => {
      try {
        const [doctorList, appointmentList, queueList, patientList] = await Promise.all([
          api("/doctors"), api(appointmentPath(user)), api(queuePath(user)), user.role === "admin" ? api("/patients") : Promise.resolve([])
        ]);
        if (active) {
          setDoctors(doctorList);
          setPatients(patientList);
          setAppointments(appointmentList);
          setQueue(queueList);
        }
      } catch (error) {
        if (active) notify(error.message);
      } finally {
        if (active) timer = window.setTimeout(load, 3000);
      }
    };
    load();
    return () => { active = false; window.clearTimeout(timer); };
  }, [user, refreshKey]);

  const refreshAppointments = async () => {
    setRefreshKey(key => key + 1);
  };

  const queueAction = async (path, method, payload) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await api(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      notify(result.message || "Queue updated.");
      setRefreshKey(key => key + 1);
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(false);
    }
  };

  const joinQueue = (appointment) => queueAction("/queue/join", "POST", {
    appointment_id: appointment.id, patient_id: user.id
  });
  const callNext = () => queueAction(`/queue/doctor/${user.id}/next`, "POST", {});
  const updateQueue = (entry, status) => queueAction(`/queue/${entry.id}/status`, "PUT", {
    doctor_id: user.id, status
  });

  const addDoctor = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const result = await api("/doctors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(newDoctor) });
      setNewDoctor({ name: "", email: "", specialization: "", password: "" });
      setRefreshKey(key => key + 1);
      notify(result.message);
    } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    if (busy || !resetDoctor) return;
    setBusy(true);
    try {
      const result = await api(`/doctors/${resetDoctor.id}/password`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({password: newPassword})
      });
      setResetDoctor(null);
      setNewPassword("");
      notify(result.message);
    } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };

  const toggleDoctor = (doctor) => {
    if (!window.confirm(`${doctor.available ? "Deactivate" : "Reactivate"} ${doctor.name}?`)) return;
    queueAction(`/doctors/${doctor.id}/active`, "PUT", {active: !doctor.available});
  };

  const saveDoctor = async (e) => {
    e.preventDefault();
    if (busy || !editingDoctor) return;
    setBusy(true);
    try {
      const result = await api(`/doctors/${editingDoctor.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editingDoctor) });
      setEditingDoctor(null);
      setRefreshKey(key => key + 1);
      notify(result.message);
    } catch (error) { notify(error.message); }
    finally { setBusy(false); }
  };

  // REAL DATABASE LOGIN
  const loginUser = async (e) => {
    e.preventDefault();

    if (!login.email || !login.password) {
      notify("Please enter your email and password.");
      return;
    }

    try {
      const response = await fetch("http://127.0.0.1:5001/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: login.email,
          password: login.password,
          role: role,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        notify(data.error || "Login failed.");
        return;
      }

      setUser({ ...data.user, token: data.token });
      setLogin({ email: "", password: "" });
      go("dashboard");
      notify("Login successful!");

    } catch (error) {
      notify("Cannot connect to the server. Please try again.");
    }
  };

  // PATIENT REGISTRATION
  const registerUser = async (e) => {
    e.preventDefault();

    if (!register.name || !register.email || !register.password) {
      notify("Please complete all required fields.");
      return;
    }

    try {
      const response = await fetch("http://127.0.0.1:5001/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(register),
      });

      const data = await response.json();

      if (!response.ok) {
        notify(data.error || "Registration failed.");
        return;
      }

      if (data.user?.id) {
        setUser({ ...data.user, token: data.token });
        go("dashboard");
      } else {
        setRole("patient");
        setLogin({ email: register.email, password: "" });
        go("login");
      }

      setRegister({ name: "", email: "", password: "", phone: "" });
      notify("Your account has been created successfully!");

    } catch (error) {
      notify("Cannot connect to the server. Please try again.");
    }
  };

  const logout = () => {
    setProfile(null);
    setProfileOpen(false);
    setOwnPassword({current: "", next: "", confirm: ""});
    setEditingDoctor(null);
    setNewDoctor({ name: "", email: "", specialization: "", password: "" });
    setResetDoctor(null);
    setNewPassword("");
    setUser(null);
    setAppointments([]);
    setDoctors([]);
    setPatients([]);
    setQueue([]);
    setBooking({ doctor: "", date: "", time: "" });
    go("home");
  };

  // APPOINTMENT BOOKING
  const bookAppointment = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!user?.id || !booking.doctor || !booking.date || !booking.time) {
      notify("Please complete all appointment details.");
      return;
    }
    setBusy(true);
    try {
      await api("/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_id: user.id,
          doctor_id: Number(booking.doctor),
          appointment_date: booking.date,
          appointment_time: booking.time
        })
      });
      setBooking({ doctor: "", date: "", time: "" });
      notify("Your appointment has been booked!");
      try { await refreshAppointments(); }
      catch { notify("Booking saved. Log in again to refresh appointments."); }
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(false);
    }
  };

  const updateAppointment = async (id, status) => {
    if (busy) return;
    setBusy(true);
    try {
      await api(`/appointments/${id}/${status === "Cancelled" ? "cancel" : "status"}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      notify("Appointment updated.");
      try { await refreshAppointments(); }
      catch { notify("Update saved. Log in again to refresh appointments."); }
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(false);
    }
  };

  const myAppointments = appointments.filter(
    (a) => a.patient_id === user?.id
  );

  const myQueue = queue.filter(
    (q) => q.patient_id === user?.id
  );

  const doctorAppointments = appointments.filter(
    (a) => a.doctor_id === user?.id
  );

  const doctorQueue = queue.filter(
    (q) => q.doctor_id === user?.id && q.date === today
  );

  const allWaiting = queue.filter((q) => q.status === "Waiting" && q.date === today).length;

  const statusClass = (status) => status.toLowerCase();

  const Status = ({ status }) => (
    <span className={`status ${statusClass(status)}`}>{status}</span>
  );

  // NAVIGATION BAR
  const Navbar = () => (
    <nav className="navbar">
      <div className="nav-container">
        <div className="logo" onClick={() => go("home")}>
          <span className="logo-icon">✚</span>
          Care<span>Queue</span>
        </div>

        <div className="nav-links">
          <button onClick={() => go("home")}>Home</button>
          <button onClick={() => go("home")}>About</button>
          <button onClick={() => go("home")}>Services</button>
          {user ? (
            <>
              <button onClick={() => go("dashboard")}>Dashboard</button>
              <button className="nav-login" onClick={logout}>Logout</button>
            </>
          ) : (
            <button className="nav-login" onClick={() => go("roles")}>
              Login
            </button>
          )}
        </div>
      </div>
    </nav>
  );

  // FOOTER
  const Footer = () => (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <div className="logo footer-logo">
            <span className="logo-icon">✚</span>
            Care<span>Queue</span>
          </div>
          <p>Smarter healthcare. Shorter waiting times.</p>
        </div>
        <div className="footer-right">
          <p>© 2026 CareQueue. All rights reserved.</p>
          <p>Clinic Queue Management System</p>
        </div>
      </div>
    </footer>
  );

  // HOME PAGE
  const Home = () => (
    <>
      <section className="hero">
        <div className="hero-content">
          <div className="hero-tag">✦ SMARTER HEALTHCARE MANAGEMENT</div>
          <h1>Healthcare made<br />easier with <span>CareQueue.</span></h1>
          <p>
            Book appointments, manage your waiting time, and connect
            with healthcare professionals — all in one place.
          </p>
          <div className="hero-actions">
            <button className="primary-btn" onClick={() => go("roles")}>
              Get Started <span>→</span>
            </button>
            <button className="outline-btn" onClick={() => go("roles")}>
              Book an Appointment
            </button>
          </div>
          <div className="hero-points">
            <span>✓ Easy appointment booking</span>
            <span>✓ Real-time queue updates</span>
            <span>✓ Simple and secure access</span>
          </div>
        </div>

        <div className="hero-visual">
          <div className="hero-circle">
            <div className="medical-symbol">✚</div>
          </div>
          <div className="floating-card floating-top">
            <span className="float-icon">✓</span>
            <div><strong>Appointment confirmed</strong><small>Your booking is ready</small></div>
          </div>
          <div className="floating-card floating-bottom">
            <div className="queue-number">03</div>
            <div><strong>Your queue position</strong><small>Almost your turn!</small></div>
          </div>
        </div>
      </section>

      <section className="stats-section">
        <div><strong>24/7</strong><span>Online access</span></div>
        <div><strong>Easy</strong><span>Appointment booking</span></div>
        <div><strong>Smart</strong><span>Queue management</span></div>
        <div><strong>Simple</strong><span>Patient experience</span></div>
      </section>

      <section className="section" id="services">
        <div className="section-heading">
          <span className="eyebrow">WHAT WE OFFER</span>
          <h2>Healthcare management made simple</h2>
          <p>Everything you need to manage your clinic visits in one place.</p>
        </div>

        <div className="service-grid">
          <div className="service-card">
            <div className="service-icon blue">▣</div>
            <h3>Online Appointments</h3>
            <p>Book your appointments without waiting in long reception lines.</p>
          </div>
          <div className="service-card">
            <div className="service-icon green">◷</div>
            <h3>Queue Tracking</h3>
            <p>Keep track of your queue position and know when your turn is coming.</p>
          </div>
          <div className="service-card">
            <div className="service-icon purple">♙</div>
            <h3>Doctor Management</h3>
            <p>Connect with doctors and manage appointments efficiently.</p>
          </div>
          <div className="service-card">
            <div className="service-icon orange">▤</div>
            <h3>Admin Dashboard</h3>
            <p>Manage patients, doctors, appointments and clinic activity.</p>
          </div>
        </div>
      </section>

      <section className="cta-section">
        <h2>Ready for a better clinic experience?</h2>
        <p>Join CareQueue and make your healthcare visits easier.</p>
        <button className="white-btn" onClick={() => go("roles")}>
          Get Started Today →
        </button>
      </section>
    </>
  );

  // ROLE SELECTION
  const Roles = () => (
    <section className="auth-page">
      <div className="auth-card role-card">
        <button className="back-btn" onClick={() => go("home")}>← Back to home</button>
        <span className="eyebrow">WELCOME TO CAREQUEUE</span>
        <h2>Choose your account</h2>
        <p>Select how you want to access the system.</p>

        <div className="role-list">
          {[
            { id: "patient", icon: "♙", title: "Patient", description: "Book appointments and track your queue" },
            { id: "doctor", icon: "⚕", title: "Doctor", description: "Manage appointments and patient queues" },
            { id: "admin", icon: "⚙", title: "Administrator", description: "Manage the clinic system" }
          ].map((item) => (
            <button
              className="role-option"
              key={item.id}
              onClick={() => {
                setRole(item.id);
                go("login");
              }}
            >
              <span className="role-icon">{item.icon}</span>
              <span className="role-text">
                <strong>{item.title}</strong>
                <small>{item.description}</small>
              </span>
              <span className="role-arrow">→</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );

  // LOGIN PAGE
  const Login = () => (
    <section className="auth-page">
      <div className="auth-card">
        <button className="back-btn" onClick={() => go("roles")}>← Change account type</button>
        <div className="auth-icon">✚</div>
        <span className="eyebrow">{role.toUpperCase()} PORTAL</span>
        <h2>Welcome back!</h2>
        <p>Login to your CareQueue account.</p>

        <form onSubmit={loginUser}>
          <label>Email address</label>
          <input
            type="email"
            placeholder="Enter your email"
            value={login.email}
            onChange={(e) => setLogin({ ...login, email: e.target.value })}
            required
          />

          <label>Password</label>
          <input
            type="password"
            placeholder="Enter your password"
            value={login.password}
            onChange={(e) => setLogin({ ...login, password: e.target.value })}
            required
          />

          <button className="primary-btn full-btn" type="submit">
            Login to Account →
          </button>
        </form>

        {role === "patient" && (
          <p className="auth-switch">
            Don't have an account?{" "}
            <button onClick={() => go("register")}>Register here</button>
          </p>
        )}
      </div>
    </section>
  );

  // PATIENT REGISTRATION
  const Register = () => (
    <section className="auth-page">
      <div className="auth-card">
        <button className="back-btn" onClick={() => go("login")}>← Back to login</button>
        <div className="auth-icon">♙</div>
        <span className="eyebrow">PATIENT REGISTRATION</span>
        <h2>Create an account</h2>
        <p>Register to start using CareQueue.</p>

        <form onSubmit={registerUser}>
          <label>Full name</label>
          <input
            placeholder="Enter your full name"
            value={register.name}
            onChange={(e) => setRegister({ ...register, name: e.target.value })}
            required
          />

          <label>Email address</label>
          <input
            type="email"
            placeholder="Enter your email"
            value={register.email}
            onChange={(e) => setRegister({ ...register, email: e.target.value })}
            required
          />

          <label>Phone number</label>
          <input
            placeholder="Enter your phone number"
            value={register.phone}
            onChange={(e) => setRegister({ ...register, phone: e.target.value })}
          />

          <label>Password</label>
          <input
            type="password"
            placeholder="Create a password"
            value={register.password}
            onChange={(e) => setRegister({ ...register, password: e.target.value })}
            required
          />

          <button className="primary-btn full-btn" type="submit">
            Create Account →
          </button>
        </form>
      </div>
    </section>
  );

  // PATIENT DASHBOARD
  const PatientDashboard = () => (
    <>
      <div className="dashboard-welcome">
        <div>
          <span className="eyebrow">PATIENT DASHBOARD</span>
          <h2>Hello, {user.name} 👋</h2>
          <p>Welcome to your personal healthcare dashboard.</p>
        </div>
        <button className="primary-btn" onClick={() => document.getElementById("booking-form")?.scrollIntoView({ behavior: "smooth" })}>
          + Book Appointment
        </button>
      </div>

      <div className="dashboard-stats">
        <div className="dash-stat"><span>My Appointments</span><strong>{myAppointments.length}</strong><small>Total bookings</small></div>
        <div className="dash-stat"><span>Upcoming</span><strong>{myAppointments.filter(a => a.status !== "Completed" && a.status !== "Cancelled").length}</strong><small>Not completed</small></div>
        <div className="dash-stat"><span>Queue Entries</span><strong>{myQueue.length}</strong><small>Your queue records</small></div>
      </div>

      <div className="dashboard-grid">
        <section className="dashboard-panel" id="booking-form">
          <div className="panel-heading">
            <div><h3>Book an appointment</h3><p>Choose your preferred doctor and time.</p></div>
            <span className="panel-icon">▣</span>
          </div>
          <form onSubmit={bookAppointment} className="booking-form">
            <label>Select doctor</label>
            <select value={booking.doctor} onChange={(e) => setBooking({ ...booking, doctor: e.target.value })} required>
              <option value="">Choose a doctor</option>
              {doctors.map(d => <option key={d.id} value={d.id}>{d.name} — {d.specialty}</option>)}
            </select>
            <div className="form-row">
              <div>
                <label>Date</label>
                <input type="date" min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split("T")[0]} value={booking.date} onChange={(e) => setBooking({ ...booking, date: e.target.value })} required />
              </div>
              <div>
                <label>Time</label>
                <input type="time" value={booking.time} onChange={(e) => setBooking({ ...booking, time: e.target.value })} required />
              </div>
            </div>
            <button className="primary-btn full-btn" disabled={busy || !doctors.length}>{busy ? "Please wait..." : "Confirm Appointment →"}</button>
          </form>
        </section>

        <section className="dashboard-panel">
          <div className="panel-heading">
            <div><h3>Registered doctors</h3><p>Choose a healthcare professional.</p></div>
            <span className="panel-icon">⚕</span>
          </div>
          {doctors.map(d => (
            <div className="doctor-item" key={d.id}>
              <div className="doctor-avatar">⚕</div>
              <div className="doctor-info"><strong>{d.name}</strong><small>{d.specialty}</small></div>
              <span className="available-dot">Listed</span>
            </div>
          ))}
        </section>
      </div>

      <section className="dashboard-panel table-panel">
        <div className="panel-heading">
          <div><h3>My appointments</h3><p>View and manage your bookings.</p></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Doctor</th><th>Date</th><th>Time</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {myAppointments.length ? myAppointments.map(a => (
                <tr key={a.id}>
                  <td>{a.doctor}</td><td>{a.date}</td><td>{a.time}</td>
                  <td><Status status={a.status} /></td>
                  <td>
                    {a.status === "Confirmed" && a.date === today && <button className="small-btn" disabled={busy} onClick={() => joinQueue(a)}>Join Queue</button>}
                    {a.status === "Confirmed" && a.date > today && <small>Check in on appointment date </small>}
                    {["Confirmed", "Pending"].includes(a.status) && <button className="small-btn danger-btn" disabled={busy} onClick={() => updateAppointment(a.id, "Cancelled")}>Cancel</button>}
                    {!["Confirmed", "Pending"].includes(a.status) && "—"}
                  </td>
                </tr>
              )) : <tr><td colSpan="5" className="empty-cell">You have no appointments yet. Book your first appointment above.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="dashboard-panel table-panel">
        <div className="panel-heading"><div><h3>My queue status</h3><p>Check your current queue entries.</p></div></div>
        {myQueue.length ? myQueue.map(q => (
          <div className="queue-item" key={q.id}>
            <div className="queue-number">#{q.number}</div>
            <div className="doctor-info"><strong>{q.doctor}</strong><small>{q.date} · {q.status === "Waiting" ? `${q.ahead} patient(s) ahead` : q.status}</small></div>
            <Status status={q.status} />
          </div>
        )) : <p className="empty-cell">No queue entries yet.</p>}
      </section>
    </>
  );

  // DOCTOR DASHBOARD
  const DoctorDashboard = () => (
    <>
      <div className="dashboard-welcome">
        <div>
          <span className="eyebrow">DOCTOR DASHBOARD</span>
          <h2>Welcome, {user.name} 👋</h2>
          <p>Manage your appointments and patient queue.</p>
        </div>
      </div>

      <div className="dashboard-stats">
        <div className="dash-stat"><span>Appointments</span><strong>{doctorAppointments.length}</strong><small>Assigned to you</small></div>
        <div className="dash-stat"><span>Waiting Patients</span><strong>{doctorQueue.filter(q => q.status === "Waiting").length}</strong><small>In your queue</small></div>
        <div className="dash-stat"><span>Completed</span><strong>{doctorQueue.filter(q => q.status === "Completed").length}</strong><small>Queue patients</small></div>
      </div>

      <section className="dashboard-panel table-panel">
        <div className="panel-heading"><div><h3>My appointments</h3><p>Appointments assigned to your account.</p></div></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Patient</th><th>Date</th><th>Time</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {doctorAppointments.length ? doctorAppointments.map(a => (
                <tr key={a.id}>
                  <td>{a.patient}</td><td>{a.date}</td><td>{a.time}</td><td><Status status={a.status} /></td>
                  <td>
                    {["Confirmed", "Pending"].includes(a.status) ?
                      <button className="small-btn" disabled={busy} onClick={() => updateAppointment(a.id, "Completed")}>Complete</button> : "—"}
                  </td>
                </tr>
              )) : <tr><td colSpan="5" className="empty-cell">No appointments assigned to this account.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="dashboard-panel table-panel">
        <div className="panel-heading">
          <div><h3>Patient queue</h3><p>Call the next waiting patient.</p></div>
          <button className="primary-btn" disabled={busy || !doctorQueue.some(q => q.status === "Waiting") || doctorQueue.some(q => ["Called", "In Progress"].includes(q.status))} onClick={callNext}>Call Next Patient →</button>
        </div>
        {doctorQueue.length ? doctorQueue.map(q => (
          <div className="queue-item" key={q.id}>
            <div className="queue-number">#{q.number}</div>
            <div className="doctor-info"><strong>{q.patient}</strong><small>Queue number {q.number} · {q.date}</small></div>
            <Status status={q.status} />
            {q.status === "Called" && <button className="small-btn" disabled={busy} onClick={() => updateQueue(q, "In Progress")}>Start Consultation</button>}
            {q.status === "In Progress" && <button className="small-btn" disabled={busy} onClick={() => updateQueue(q, "Completed")}>Finish Consultation</button>}
          </div>
        )) : <p className="empty-cell">No queue entries yet.</p>}
      </section>
    </>
  );

  const filteredAppointments = appointments.filter(a => {
    const query = appointmentSearch.trim().toLowerCase();
    return (!query || `${a.patient || ""} ${a.doctor || ""}`.toLowerCase().includes(query)) &&
      (!appointmentStatus || a.status === appointmentStatus) &&
      (!appointmentDate || a.date === appointmentDate);
  });

  // ADMIN DASHBOARD
  const AdminDashboard = () => (
    <>
      <div className="dashboard-welcome">
        <div>
          <span className="eyebrow">ADMINISTRATOR DASHBOARD</span>
          <h2>Welcome, {user.name} 👋</h2>
          <p>Manage and monitor clinic activities.</p>
        </div>
      </div>

      <div className="dashboard-stats">
        <div className="dash-stat"><span>Total Doctors</span><strong>{doctors.length}</strong><small>{doctors.filter(d => d.available).length} active · {doctors.filter(d => !d.available).length} inactive</small></div>
        <div className="dash-stat"><span>Appointments</span><strong>{appointments.length}</strong><small>All bookings</small></div>
        <div className="dash-stat"><span>Waiting Patients</span><strong>{allWaiting}</strong><small>Currently waiting</small></div>
        <div className="dash-stat"><span>Completed</span><strong>{appointments.filter(a => a.status === "Completed").length}</strong><small>Completed appointments</small></div>
      </div>

      <section className="dashboard-panel table-panel">
        <div className="panel-heading"><div><h3>All appointments</h3><p>Showing {filteredAppointments.length} of {appointments.length} appointments.</p></div></div>
        <div className="booking-form">
          <label>Search patient or doctor</label>
          <input type="search" placeholder="Enter a name" value={appointmentSearch} onChange={e => setAppointmentSearch(e.target.value)} />
          <label>Status</label>
          <select value={appointmentStatus} onChange={e => setAppointmentStatus(e.target.value)}>
            <option value="">All statuses</option>
            {[...new Set(appointments.map(a => a.status))].filter(Boolean).sort().map(status => <option key={status} value={status}>{status}</option>)}
          </select>
          <label>Appointment date</label>
          <input type="date" value={appointmentDate} onChange={e => setAppointmentDate(e.target.value)} />
          <button type="button" className="small-btn" onClick={() => {setAppointmentSearch(""); setAppointmentStatus(""); setAppointmentDate("");}}>Clear filters</button>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Patient</th><th>Doctor</th><th>Date</th><th>Time</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {filteredAppointments.length ? filteredAppointments.map(a => (
                <tr key={a.id}>
                  <td>{a.patient}</td><td>{a.doctor}</td><td>{a.date}</td><td>{a.time}</td><td><Status status={a.status} /></td>
                  <td>
                    {a.status !== "Cancelled" && a.status !== "Completed" ?
                      <button className="small-btn danger-btn" disabled={busy} onClick={() => updateAppointment(a.id, "Cancelled")}>Cancel</button> : "—"}
                  </td>
                </tr>
              )) : <tr><td colSpan="6" className="empty-cell">No matching appointments.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="dashboard-panel">
        <div className="panel-heading"><div><h3>Add a doctor</h3><p>Create a doctor login account.</p></div></div>
        <form className="booking-form" onSubmit={addDoctor}>
          <label>Full name</label>
          <input required maxLength={100} value={newDoctor.name} onChange={e => setNewDoctor({...newDoctor, name: e.target.value})} />
          <label>Email address</label>
          <input required type="email" maxLength={120} value={newDoctor.email} onChange={e => setNewDoctor({...newDoctor, email: e.target.value})} />
          <label>Specialization</label>
          <input required maxLength={100} value={newDoctor.specialization} onChange={e => setNewDoctor({...newDoctor, specialization: e.target.value})} />
          <label>Password</label>
          <input required type="password" minLength={8} maxLength={128} autoComplete="new-password" value={newDoctor.password} onChange={e => setNewDoctor({...newDoctor, password: e.target.value})} />
          <button className="primary-btn full-btn" disabled={busy}>Add Doctor</button>
        </form>
      </section>

      <section className="dashboard-panel table-panel">
        <div className="panel-heading"><div><h3>Doctor directory</h3><p>Doctors currently listed in the system.</p></div></div>
        {doctors.map(d => (
          <div className="doctor-item" key={d.id}>
            <div className="doctor-avatar">⚕</div>
            <div className="doctor-info"><strong>{d.name}</strong><small>{d.specialty}</small></div>
            <button className="small-btn" disabled={busy} onClick={() => setEditingDoctor({id: d.id, name: d.name, email: d.email || "", specialization: d.specialization || ""})}>Edit</button>
            <button className="small-btn" disabled={busy} onClick={() => {setResetDoctor(d); setNewPassword("");}}>Reset Password</button>
            <span>{d.available ? "Active" : "Inactive"}</span>
            <button className="small-btn" disabled={busy} onClick={() => toggleDoctor(d)}>{d.available ? "Deactivate" : "Reactivate"}</button>
          </div>
        ))}
        {resetDoctor && <form className="booking-form" onSubmit={resetPassword}>
          <h3>Reset password for {resetDoctor.name}</h3>
          <label>New password</label>
          <input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
          <button className="primary-btn full-btn" disabled={busy}>Save New Password</button>
          <button type="button" className="small-btn" onClick={() => {setResetDoctor(null); setNewPassword("");}}>Cancel</button>
        </form>}
        {editingDoctor && <form className="booking-form" onSubmit={saveDoctor}>
          <h3>Edit doctor</h3>
          <label>Full name</label>
          <input required maxLength={100} value={editingDoctor.name} onChange={e => setEditingDoctor({...editingDoctor, name: e.target.value})} />
          <label>Email address</label>
          <input required type="email" maxLength={120} value={editingDoctor.email} onChange={e => setEditingDoctor({...editingDoctor, email: e.target.value})} />
          <label>Specialization</label>
          <input required maxLength={100} value={editingDoctor.specialization} onChange={e => setEditingDoctor({...editingDoctor, specialization: e.target.value})} />
          <button className="primary-btn full-btn" disabled={busy}>Save Changes</button>
          <button type="button" className="small-btn" disabled={busy} onClick={() => setEditingDoctor(null)}>Cancel</button>
        </form>}
      </section>

      <section className="dashboard-panel table-panel">
        <div className="panel-heading"><div><h3>Patient directory</h3><p>Registered patients ({patients.length})</p></div></div>
        <div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th></tr></thead><tbody>
          {patients.map(p => <tr key={p.id}><td>{p.name}</td><td>{p.email}</td><td>{p.phone || "—"}</td></tr>)}
        </tbody></table></div>
      </section>
      <section className="dashboard-panel table-panel">
        <div className="panel-heading"><div><h3>Queue overview</h3><p>Current patient queue across the clinic.</p></div></div>
        {queue.length ? queue.map(q => (
          <div className="queue-item" key={q.id}>
            <div className="queue-number">#{q.number}</div>
            <div className="doctor-info"><strong>{q.patient}</strong><small>{q.doctor} · {q.date}</small></div>
            <Status status={q.status} />
          </div>
        )) : <p className="empty-cell">No queue entries yet.</p>}
      </section>
    </>
  );

  const openProfile = async () => {
    if (profileOpen) { setProfileOpen(false); setOwnPassword({current: "", next: "", confirm: ""}); return; }
    try { setProfile(await api("/profile")); setProfileOpen(true); }
    catch (error) { notify(error.message); }
  };
  const saveProfile = async (e) => {
    e.preventDefault(); setProfileBusy(true);
    try {
      const updated = await api("/profile", {method: "PUT", headers: {"Content-Type": "application/json"}, body: JSON.stringify({name: profile.name, phone: profile.phone})});
      setProfile(updated); setUser(prev => ({...prev, name: updated.name})); notify("Profile updated.");
    } catch (error) { notify(error.message); } finally { setProfileBusy(false); }
  };
  const changeOwnPassword = async (e) => {
    e.preventDefault();
    if (ownPassword.next !== ownPassword.confirm) { notify("Passwords do not match."); return; }
    setProfileBusy(true);
    try {
      await api("/profile/password", {method: "PUT", headers: {"Content-Type": "application/json"}, body: JSON.stringify({current_password: ownPassword.current, new_password: ownPassword.next})});
      logout(); notify("Password changed. Please log in again.");
    } catch (error) { notify(error.message); } finally { setProfileBusy(false); }
  };
  const ProfilePanel = () => (
    <section className="dashboard-panel">
      <button className="primary-btn" onClick={openProfile}>{profileOpen ? "Close account settings" : "My Account Settings"}</button>
      {profileOpen && profile && <>
        <h3>My profile</h3><p>{profile.email}</p>
        {user.role === "patient" && <form className="booking-form" onSubmit={saveProfile}>
          <label>Full name<input required maxLength={100} value={profile.name} onChange={e => setProfile({...profile, name: e.target.value})}/></label>
          <label>Phone<input type="tel" maxLength={30} value={profile.phone || ""} onChange={e => setProfile({...profile, phone: e.target.value})}/></label>
          <button className="primary-btn" disabled={profileBusy}>Save profile</button>
        </form>}
        <h3>Change password</h3>
        <form className="booking-form" onSubmit={changeOwnPassword}>
          <label>Current password<input required type="password" autoComplete="current-password" value={ownPassword.current} onChange={e => setOwnPassword({...ownPassword, current: e.target.value})}/></label>
          <label>New password<input required type="password" autoComplete="new-password" minLength={8} maxLength={128} value={ownPassword.next} onChange={e => setOwnPassword({...ownPassword, next: e.target.value})}/></label>
          <label>Confirm new password<input required type="password" autoComplete="new-password" value={ownPassword.confirm} onChange={e => setOwnPassword({...ownPassword, confirm: e.target.value})}/></label>
          <button className="primary-btn" disabled={profileBusy}>Change password</button>
        </form>
      </>}
    </section>
  );

  // MAIN DASHBOARD
  const Dashboard = () => (
    <main className="dashboard-page">
      <div className="dashboard-container">
        {user.role === "patient" && PatientDashboard()}
        {user.role === "doctor" && DoctorDashboard()}
        {user.role === "admin" && AdminDashboard()}
        {ProfilePanel()}
      </div>
    </main>
  );

  return (
    <div className="app">
      {Navbar()}

      {message && <div className="toast-message">{message}</div>}

      {page === "home" && Home()}
      {page === "roles" && Roles()}
      {page === "login" && Login()}
      {page === "register" && Register()}
      {page === "dashboard" && user && Dashboard()}

      {Footer()}
    </div>
  );
}

export default App;