-- Initial proposed MySQL 8.4 schema. Use a fresh local development database.
CREATE DATABASE IF NOT EXISTS smartcare CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE smartcare;
CREATE TABLE roles (
 role_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 role_name VARCHAR(30) NOT NULL UNIQUE
) ENGINE=InnoDB;
CREATE TABLE users (
 user_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 role_id INT UNSIGNED NOT NULL,
 name VARCHAR(120) NOT NULL,
 email VARCHAR(254) NOT NULL UNIQUE,
 password_hash VARCHAR(255) NOT NULL,
 active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (role_id) REFERENCES roles(role_id)
) ENGINE=InnoDB;
CREATE TABLE patients (
 patient_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL UNIQUE,
 contact_number VARCHAR(30),
 FOREIGN KEY (user_id) REFERENCES users(user_id)
) ENGINE=InnoDB;
CREATE TABLE doctors (
 doctor_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL UNIQUE,
 specialisation VARCHAR(100) NOT NULL,
 FOREIGN KEY (user_id) REFERENCES users(user_id)
) ENGINE=InnoDB;
CREATE TABLE slots (
 slot_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 doctor_id BIGINT UNSIGNED NOT NULL,
 start_at DATETIME NOT NULL,
 end_at DATETIME NOT NULL,
 UNIQUE (doctor_id,start_at),
 CHECK (end_at > start_at),
 FOREIGN KEY (doctor_id) REFERENCES doctors(doctor_id)
) ENGINE=InnoDB;
CREATE TABLE appointments (
 appointment_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 patient_id BIGINT UNSIGNED NOT NULL,
 slot_id BIGINT UNSIGNED NOT NULL,
 status ENUM('BOOKED','CANCELLED','NO_SHOW','CHECKED_IN','IN_CONSULTATION','COMPLETED') NOT NULL DEFAULT 'BOOKED',
 created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 version INT UNSIGNED NOT NULL DEFAULT 1,
 UNIQUE (appointment_id,slot_id),
 INDEX (status),
 FOREIGN KEY (patient_id) REFERENCES patients(patient_id),
 FOREIGN KEY (slot_id) REFERENCES slots(slot_id)
) ENGINE=InnoDB;
CREATE TABLE reservations (
 slot_id BIGINT UNSIGNED PRIMARY KEY,
 appointment_id BIGINT UNSIGNED NOT NULL UNIQUE,
 FOREIGN KEY (slot_id) REFERENCES slots(slot_id),
 FOREIGN KEY (appointment_id,slot_id) REFERENCES appointments(appointment_id,slot_id)
) ENGINE=InnoDB;
CREATE TABLE queue (
 queue_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 appointment_id BIGINT UNSIGNED NOT NULL UNIQUE,
 doctor_id BIGINT UNSIGNED NOT NULL,
 clinic_date DATE NOT NULL,
 token_number INT UNSIGNED NOT NULL,
 state ENUM('WAITING','CALLED','SERVING','SKIPPED','CANCELLED','COMPLETED') NOT NULL DEFAULT 'WAITING',
 check_in_at DATETIME NOT NULL,
 called_at DATETIME,
 service_start_at DATETIME,
 completed_at DATETIME,
 version INT UNSIGNED NOT NULL DEFAULT 1,
 UNIQUE (doctor_id,clinic_date,token_number),
 INDEX (doctor_id,clinic_date,state),
 CHECK (token_number > 0),
 FOREIGN KEY (appointment_id) REFERENCES appointments(appointment_id),
 FOREIGN KEY (doctor_id) REFERENCES doctors(doctor_id)
) ENGINE=InnoDB;
CREATE TABLE daily_queue_counters (
 doctor_id BIGINT UNSIGNED NOT NULL,
 clinic_date DATE NOT NULL,
 next_token INT UNSIGNED NOT NULL DEFAULT 1,
 PRIMARY KEY (doctor_id,clinic_date),
 FOREIGN KEY (doctor_id) REFERENCES doctors(doctor_id)
) ENGINE=InnoDB;
CREATE TABLE notifications (
 notification_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 appointment_id BIGINT UNSIGNED NOT NULL,
 event_key VARCHAR(190) NOT NULL UNIQUE,
 type ENUM('CONFIRMATION','REMINDER') NOT NULL,
 due_at DATETIME NOT NULL,
 status ENUM('PENDING','DELIVERED','SUPPRESSED') NOT NULL DEFAULT 'PENDING',
 delivered_at DATETIME,
 read_at DATETIME,
 INDEX (status,due_at),
 FOREIGN KEY (appointment_id) REFERENCES appointments(appointment_id)
) ENGINE=InnoDB;
CREATE TABLE audit_logs (
 log_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED,
 action VARCHAR(80) NOT NULL,
 resource_type VARCHAR(80) NOT NULL,
 resource_id BIGINT UNSIGNED,
 timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 metadata JSON,
 FOREIGN KEY (user_id) REFERENCES users(user_id)
) ENGINE=InnoDB;
CREATE TABLE sessions (
 session_id VARCHAR(128) PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 expiry DATETIME NOT NULL,
 revoked_at DATETIME,
 FOREIGN KEY (user_id) REFERENCES users(user_id)
) ENGINE=InnoDB;
