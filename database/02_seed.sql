-- Run once on the fresh schema. Fictional, disabled accounts only; no login credentials.
USE smartcare;
SET time_zone = '+00:00';
START TRANSACTION;
INSERT INTO roles (role_id,role_name) VALUES (1,'patient'),(2,'receptionist'),(3,'doctor'),(4,'administrator');
INSERT INTO users (user_id,role_id,name,email,password_hash,active) VALUES
(1,1,'Demo Patient','patient@example.invalid','DISABLED_NO_PASSWORD',FALSE),
(2,2,'Demo Receptionist','reception@example.invalid','DISABLED_NO_PASSWORD',FALSE),
(3,3,'Demo Doctor','doctor@example.invalid','DISABLED_NO_PASSWORD',FALSE),
(4,4,'Demo Administrator','admin@example.invalid','DISABLED_NO_PASSWORD',FALSE);
INSERT INTO patients (patient_id,user_id,contact_number) VALUES (1,1,NULL);
INSERT INTO doctors (doctor_id,user_id,specialisation) VALUES (1,3,'General Practice');
SET @slot_start = TIMESTAMP(DATE_ADD(UTC_DATE(), INTERVAL 1 DAY),'10:00:00');
INSERT INTO slots (slot_id,doctor_id,start_at,end_at) VALUES
(1,1,@slot_start,DATE_ADD(@slot_start,INTERVAL 30 MINUTE)),
(2,1,DATE_ADD(@slot_start,INTERVAL 30 MINUTE),DATE_ADD(@slot_start,INTERVAL 60 MINUTE));
INSERT INTO appointments (appointment_id,patient_id,slot_id,status) VALUES (1,1,1,'BOOKED');
INSERT INTO reservations (slot_id,appointment_id) VALUES (1,1);
INSERT INTO notifications (appointment_id,event_key,type,due_at,status) VALUES (1,'demo-booking-1','CONFIRMATION',UTC_TIMESTAMP(),'PENDING');
COMMIT;
