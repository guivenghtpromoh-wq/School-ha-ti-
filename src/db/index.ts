import dotenv from 'dotenv';
dotenv.config();

import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';
import fs from 'fs';
import path from 'path';

const isProduction = process.env.NODE_ENV === 'production';
const databaseUrl = process.env.DATABASE_URL;

if (isProduction && (!databaseUrl || databaseUrl.trim() === '')) {
  console.warn('[AI Studio] DATABASE_URL non configuré en production — basculement vers la base PGlite locale intégrée.');
}

let clientInstance: any;
let dbInstance: any;

if (databaseUrl && databaseUrl.trim() !== '') {
  const requiresSsl = isProduction || databaseUrl.includes('sslmode=require') || databaseUrl.includes('neon.tech');
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
  });
  clientInstance = {
    query: (sql: string, params?: any[]) => pool.query(sql, params),
    exec: async (sql: string) => {
      await pool.query(sql);
    },
  };
  dbInstance = drizzlePg(pool, { schema });
} else {
  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  let pglite: PGlite;
  if (isTest) {
    pglite = new PGlite();
  } else {
    const dataDir = path.resolve(process.cwd(), 'data/pglite_db');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    pglite = new PGlite(dataDir);
  }
  clientInstance = pglite;
  dbInstance = drizzlePglite(pglite, { schema });
}

export const client = clientInstance;
export const db = dbInstance;

// PostgreSQL Schema Migration & Initialization (Strictly without any fake/demo data)
export async function initDatabase() {
  await client.exec(`
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      address TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      currency TEXT DEFAULT 'HTG' NOT NULL,
      status TEXT DEFAULT 'ACTIVE' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campuses (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      name TEXT NOT NULL,
      address TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS academic_years (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      is_current BOOLEAN DEFAULT FALSE NOT NULL,
      status TEXT DEFAULT 'ACTIVE' NOT NULL
    );

    CREATE TABLE IF NOT EXISTS terms (
      id TEXT PRIMARY KEY,
      academic_year_id TEXT REFERENCES academic_years(id) ON DELETE CASCADE NOT NULL,
      name TEXT NOT NULL,
      term_number INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      institutional_id TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      bio TEXT DEFAULT '',
      public_key_e2ee TEXT DEFAULT '',
      is_active BOOLEAN DEFAULT TRUE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_user_org_inst UNIQUE (organization_id, institutional_id),
      CONSTRAINT uq_user_org_email UNIQUE (organization_id, email)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      user_agent TEXT DEFAULT '',
      ip_address TEXT DEFAULT '',
      expires_at TIMESTAMP NOT NULL,
      is_revoked BOOLEAN DEFAULT FALSE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
      platform_identity_id TEXT,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMP NOT NULL,
      attempts INTEGER DEFAULT 0 NOT NULL,
      is_used BOOLEAN DEFAULT FALSE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activation_codes (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      code_hash TEXT NOT NULL UNIQUE,
      code_masked TEXT NOT NULL,
      role TEXT NOT NULL,
      target_identifier TEXT NOT NULL,
      target_name TEXT NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      is_revoked BOOLEAN DEFAULT FALSE NOT NULL,
      is_used BOOLEAN DEFAULT FALSE NOT NULL,
      used_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classes (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      name TEXT NOT NULL,
      level TEXT NOT NULL,
      section TEXT DEFAULT 'A',
      room TEXT DEFAULT '',
      capacity INTEGER DEFAULT 40 NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      name TEXT NOT NULL,
      code TEXT NOT NULL,
      coefficient INTEGER DEFAULT 1 NOT NULL,
      color TEXT DEFAULT '#0B3D2E',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      matricule TEXT NOT NULL,
      specialty TEXT DEFAULT '',
      hire_date TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_teacher_matricule UNIQUE (organization_id, matricule)
    );

    CREATE TABLE IF NOT EXISTS teacher_assignments (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE CASCADE NOT NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE CASCADE NOT NULL,
      class_id TEXT REFERENCES classes(id) ON DELETE CASCADE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      matricule TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      gender TEXT NOT NULL,
      birth_date TEXT NOT NULL,
      class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
      status TEXT DEFAULT 'ENROLLED' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_student_matricule UNIQUE (organization_id, matricule)
    );

    CREATE TABLE IF NOT EXISTS guardians (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      relationship TEXT DEFAULT 'Parent',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS student_guardians (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      guardian_id TEXT REFERENCES guardians(id) ON DELETE CASCADE NOT NULL,
      is_primary BOOLEAN DEFAULT FALSE NOT NULL,
      is_financial BOOLEAN DEFAULT TRUE NOT NULL,
      emergency_contact BOOLEAN DEFAULT FALSE NOT NULL
    );

    CREATE TABLE IF NOT EXISTS timetables (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      class_id TEXT REFERENCES classes(id) ON DELETE CASCADE NOT NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE CASCADE NOT NULL,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE CASCADE NOT NULL,
      day_of_week INTEGER NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      room TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS attendance_sessions (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      class_id TEXT REFERENCES classes(id) ON DELETE CASCADE NOT NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE CASCADE NOT NULL,
      date TEXT NOT NULL,
      status TEXT DEFAULT 'COMPLETED' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id TEXT PRIMARY KEY,
      session_id TEXT REFERENCES attendance_sessions(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      status TEXT NOT NULL,
      note TEXT DEFAULT '',
      recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assessments (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      class_id TEXT REFERENCES classes(id) ON DELETE CASCADE NOT NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE CASCADE NOT NULL,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE CASCADE NOT NULL,
      term_id TEXT REFERENCES terms(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      max_score DOUBLE PRECISION DEFAULT 100 NOT NULL,
      weight DOUBLE PRECISION DEFAULT 1 NOT NULL,
      date TEXT NOT NULL,
      status TEXT DEFAULT 'DRAFT' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS grades (
      id TEXT PRIMARY KEY,
      assessment_id TEXT REFERENCES assessments(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      score DOUBLE PRECISION NOT NULL,
      comment TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_grade_assessment_student UNIQUE (assessment_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS grade_history (
      id TEXT PRIMARY KEY,
      grade_id TEXT REFERENCES grades(id) ON DELETE CASCADE NOT NULL,
      previous_score DOUBLE PRECISION NOT NULL,
      new_score DOUBLE PRECISION NOT NULL,
      reason TEXT NOT NULL,
      changed_by_user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      changed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS report_cards (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      term_id TEXT REFERENCES terms(id) ON DELETE CASCADE NOT NULL,
      class_id TEXT REFERENCES classes(id) ON DELETE CASCADE NOT NULL,
      average DOUBLE PRECISION NOT NULL,
      total_absences INTEGER DEFAULT 0 NOT NULL,
      rank INTEGER DEFAULT 1 NOT NULL,
      class_size INTEGER DEFAULT 1 NOT NULL,
      mention TEXT DEFAULT '',
      status TEXT DEFAULT 'GENERATED' NOT NULL,
      generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_report_card UNIQUE (student_id, term_id)
    );

    CREATE TABLE IF NOT EXISTS admissions (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      candidate_first_name TEXT NOT NULL,
      candidate_last_name TEXT NOT NULL,
      birth_date TEXT NOT NULL,
      gender TEXT NOT NULL,
      target_class_id TEXT REFERENCES classes(id) ON DELETE SET NULL,
      parent_name TEXT NOT NULL,
      parent_email TEXT NOT NULL,
      parent_phone TEXT NOT NULL,
      status TEXT DEFAULT 'PENDING' NOT NULL,
      notes TEXT DEFAULT '',
      submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      class_id TEXT REFERENCES classes(id) ON DELETE CASCADE NOT NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE CASCADE NOT NULL,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT DEFAULT 'PUBLISHED' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assignment_submissions (
      id TEXT PRIMARY KEY,
      assignment_id TEXT REFERENCES assignments(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      content TEXT DEFAULT '',
      attachment_url TEXT DEFAULT '',
      score DOUBLE PRECISION,
      feedback TEXT DEFAULT '',
      submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_submission UNIQUE (assignment_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS courses (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      class_id TEXT REFERENCES classes(id) ON DELETE CASCADE NOT NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE CASCADE NOT NULL,
      teacher_id TEXT REFERENCES teachers(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      cover_url TEXT DEFAULT '',
      status TEXT DEFAULT 'PUBLISHED' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lessons (
      id TEXT PRIMARY KEY,
      course_id TEXT REFERENCES courses(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      content TEXT DEFAULT '',
      video_url TEXT DEFAULT '',
      order_index INTEGER DEFAULT 1 NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quizzes (
      id TEXT PRIMARY KEY,
      course_id TEXT REFERENCES courses(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      time_limit_minutes INTEGER DEFAULT 30 NOT NULL,
      max_score DOUBLE PRECISION DEFAULT 100 NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quiz_questions (
      id TEXT PRIMARY KEY,
      quiz_id TEXT REFERENCES quizzes(id) ON DELETE CASCADE NOT NULL,
      question TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_index INTEGER NOT NULL,
      points DOUBLE PRECISION DEFAULT 10 NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id TEXT PRIMARY KEY,
      quiz_id TEXT REFERENCES quizzes(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      score DOUBLE PRECISION NOT NULL,
      completed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      author_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      content TEXT NOT NULL,
      media_url TEXT DEFAULT '',
      media_type TEXT DEFAULT 'TEXT' NOT NULL,
      status TEXT DEFAULT 'ACTIVE' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      post_id TEXT REFERENCES posts(id) ON DELETE CASCADE NOT NULL,
      author_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reactions (
      id TEXT PRIMARY KEY,
      post_id TEXT REFERENCES posts(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      reaction_type TEXT DEFAULT 'LIKE' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_post_reaction UNIQUE (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS follows (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      follower_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      following_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_follow UNIQUE (follower_id, following_id)
    );

    CREATE TABLE IF NOT EXISTS social_reports (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      reporter_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      post_id TEXT REFERENCES posts(id) ON DELETE CASCADE NOT NULL,
      reason TEXT NOT NULL,
      status TEXT DEFAULT 'PENDING' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      creator_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS group_members (
      id TEXT PRIMARY KEY,
      group_id TEXT REFERENCES groups(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      role TEXT DEFAULT 'MEMBER' NOT NULL,
      joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_group_member UNIQUE (group_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      is_group BOOLEAN DEFAULT FALSE NOT NULL,
      name TEXT DEFAULT '',
      group_id TEXT REFERENCES groups(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversation_members (
      id TEXT PRIMARY KEY,
      conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_conv_member UNIQUE (conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE NOT NULL,
      sender_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      ciphertext TEXT NOT NULL,
      iv TEXT NOT NULL,
      sender_public_key TEXT NOT NULL,
      attachment_url TEXT DEFAULT '',
      is_read BOOLEAN DEFAULT FALSE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE NOT NULL,
      caller_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      call_type TEXT NOT NULL,
      status TEXT DEFAULT 'INITIATED' NOT NULL,
      started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      ended_at TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS call_participants (
      id TEXT PRIMARY KEY,
      call_id TEXT REFERENCES calls(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      status TEXT DEFAULT 'INVITED' NOT NULL,
      joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    -- FINANCIAL TABLES USING NUMERIC(12,2) - STRICTLY CASH ONLY
    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL,
      balance NUMERIC(12,2) NOT NULL,
      due_date TEXT NOT NULL,
      status TEXT DEFAULT 'PENDING' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT chk_invoice_amount_positive CHECK (amount >= 0),
      CONSTRAINT chk_invoice_balance_positive CHECK (balance >= 0)
    );

    CREATE TABLE IF NOT EXISTS cash_registers (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      name TEXT NOT NULL,
      current_balance NUMERIC(12,2) DEFAULT 0.00 NOT NULL,
      is_open BOOLEAN DEFAULT FALSE NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cash_sessions (
      id TEXT PRIMARY KEY,
      cash_register_id TEXT REFERENCES cash_registers(id) ON DELETE CASCADE NOT NULL,
      cashier_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      opening_balance NUMERIC(12,2) NOT NULL,
      theoretical_balance NUMERIC(12,2) NOT NULL,
      actual_balance NUMERIC(12,2),
      variance NUMERIC(12,2) DEFAULT 0.00,
      status TEXT DEFAULT 'OPEN' NOT NULL,
      opened_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      closed_at TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      invoice_id TEXT REFERENCES invoices(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      cash_session_id TEXT REFERENCES cash_sessions(id) ON DELETE SET NULL,
      cashier_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      amount_received NUMERIC(12,2) NOT NULL,
      payment_method TEXT DEFAULT 'CASH' NOT NULL,
      receipt_number TEXT NOT NULL UNIQUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT chk_payment_received_positive CHECK (amount_received > 0)
    );

    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY,
      payment_id TEXT REFERENCES payments(id) ON DELETE CASCADE NOT NULL,
      receipt_number TEXT NOT NULL UNIQUE,
      student_name TEXT NOT NULL,
      student_matricule TEXT NOT NULL,
      class_name TEXT NOT NULL,
      amount NUMERIC(12,2) NOT NULL,
      currency TEXT DEFAULT 'HTG' NOT NULL,
      cashier_name TEXT NOT NULL,
      invoice_title TEXT NOT NULL,
      balance_remaining NUMERIC(12,2) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      CONSTRAINT uq_account_code UNIQUE (organization_id, code)
    );

    CREATE TABLE IF NOT EXISTS journal_entries (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      entry_number TEXT NOT NULL,
      date TEXT NOT NULL,
      description TEXT NOT NULL,
      reference TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_journal_entry UNIQUE (organization_id, entry_number)
    );

    CREATE TABLE IF NOT EXISTS journal_lines (
      id TEXT PRIMARY KEY,
      journal_entry_id TEXT REFERENCES journal_entries(id) ON DELETE CASCADE NOT NULL,
      account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE NOT NULL,
      debit NUMERIC(12,2) DEFAULT 0.00 NOT NULL,
      credit NUMERIC(12,2) DEFAULT 0.00 NOT NULL,
      CONSTRAINT chk_debit_positive CHECK (debit >= 0),
      CONSTRAINT chk_credit_positive CHECK (credit >= 0)
    );

    -- HR MODULE
    CREATE TABLE IF NOT EXISTS hr_employees (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      matricule TEXT NOT NULL,
      department TEXT NOT NULL,
      position TEXT NOT NULL,
      hire_date TEXT NOT NULL,
      base_salary NUMERIC(12,2) NOT NULL,
      status TEXT DEFAULT 'ACTIVE' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hr_contracts (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      employee_id TEXT REFERENCES hr_employees(id) ON DELETE CASCADE NOT NULL,
      contract_type TEXT NOT NULL,
      startDate TEXT NOT NULL,
      endDate TEXT,
      terms TEXT DEFAULT '',
      status TEXT DEFAULT 'ACTIVE' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hr_leaves (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      employee_id TEXT REFERENCES hr_employees(id) ON DELETE CASCADE NOT NULL,
      leave_type TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT DEFAULT 'PENDING' NOT NULL,
      approved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hr_payroll (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      employee_id TEXT REFERENCES hr_employees(id) ON DELETE CASCADE NOT NULL,
      period TEXT NOT NULL,
      base_salary NUMERIC(12,2) NOT NULL,
      deductions NUMERIC(12,2) DEFAULT 0.00 NOT NULL,
      allowances NUMERIC(12,2) DEFAULT 0.00 NOT NULL,
      net_salary NUMERIC(12,2) NOT NULL,
      status TEXT DEFAULT 'DRAFT' NOT NULL,
      payment_date TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    -- LIBRARY MODULE
    CREATE TABLE IF NOT EXISTS library_books (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      isbn TEXT DEFAULT '',
      category TEXT NOT NULL,
      total_copies INTEGER DEFAULT 1 NOT NULL,
      available_copies INTEGER DEFAULT 1 NOT NULL,
      location TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS library_loans (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      book_id TEXT REFERENCES library_books(id) ON DELETE CASCADE NOT NULL,
      borrower_user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      borrow_date TEXT NOT NULL,
      due_date TEXT NOT NULL,
      return_date TEXT,
      status TEXT DEFAULT 'BORROWED' NOT NULL,
      penalty_amount NUMERIC(12,2) DEFAULT 0.00 NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    -- TRANSPORT MODULE
    CREATE TABLE IF NOT EXISTS transport_vehicles (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      plate_number TEXT NOT NULL,
      model TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      driver_name TEXT NOT NULL,
      driver_phone TEXT NOT NULL,
      status TEXT DEFAULT 'ACTIVE' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transport_routes (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      vehicle_id TEXT REFERENCES transport_vehicles(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      stops TEXT NOT NULL,
      schedule_time TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transport_assignments (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      route_id TEXT REFERENCES transport_routes(id) ON DELETE CASCADE NOT NULL,
      status TEXT DEFAULT 'ACTIVE' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    -- CANTEEN MODULE
    CREATE TABLE IF NOT EXISTS canteen_menus (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      week_date TEXT NOT NULL,
      day_of_week INTEGER NOT NULL,
      meal_description TEXT NOT NULL,
      allergens TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS canteen_subscriptions (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      plan_type TEXT NOT NULL,
      valid_until TEXT NOT NULL,
      status TEXT DEFAULT 'ACTIVE' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    -- INVENTORY & MAINTENANCE
    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      quantity INTEGER DEFAULT 0 NOT NULL,
      unit TEXT DEFAULT 'UNITÉ' NOT NULL,
      min_threshold INTEGER DEFAULT 5 NOT NULL,
      unit_value NUMERIC(12,2) DEFAULT 0.00 NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_transactions (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      item_id TEXT REFERENCES inventory_items(id) ON DELETE CASCADE NOT NULL,
      transaction_type TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      reference TEXT DEFAULT '',
      performed_by_user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS maintenance_tickets (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      asset TEXT NOT NULL,
      priority TEXT DEFAULT 'MEDIUM' NOT NULL,
      status TEXT DEFAULT 'PENDING' NOT NULL,
      assigned_to TEXT DEFAULT '',
      cost NUMERIC(12,2) DEFAULT 0.00,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    -- HEALTH & DISCIPLINE (Confidential and audited)
    CREATE TABLE IF NOT EXISTS health_records (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      blood_group TEXT DEFAULT '',
      allergies TEXT DEFAULT '',
      emergency_instructions TEXT DEFAULT '',
      medical_notes TEXT DEFAULT '',
      confidential BOOLEAN DEFAULT TRUE NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_student_health UNIQUE (organization_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS discipline_incidents (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE CASCADE NOT NULL,
      reported_by_user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      incident_date TEXT NOT NULL,
      description TEXT NOT NULL,
      severity TEXT NOT NULL,
      sanction TEXT DEFAULT '',
      status TEXT DEFAULT 'RECORDED' NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      file_url TEXT NOT NULL,
      student_id TEXT REFERENCES students(id) ON DELETE SET NULL,
      uploaded_by_user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link TEXT DEFAULT '',
      is_read BOOLEAN DEFAULT FALSE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT DEFAULT '',
      ip TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS document_sequences (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      sequence_type TEXT NOT NULL,
      current_value INTEGER DEFAULT 0 NOT NULL,
      CONSTRAINT uq_seq UNIQUE (organization_id, sequence_type)
    );

    CREATE TABLE IF NOT EXISTS idempotency_keys (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      key TEXT NOT NULL,
      response_body TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      CONSTRAINT uq_idempotency UNIQUE (organization_id, key)
    );

    CREATE TABLE IF NOT EXISTS school_requests (
      id TEXT PRIMARY KEY,
      institution_name TEXT NOT NULL,
      institution_type TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      department TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      responsible_name TEXT NOT NULL,
      responsible_function TEXT NOT NULL,
      estimated_student_count INTEGER NOT NULL,
      message TEXT DEFAULT '',
      optional_documents TEXT DEFAULT '',
      status TEXT DEFAULT 'PENDING' NOT NULL,
      review_notes TEXT DEFAULT '',
      reviewed_by_user_id TEXT,
      reviewed_at TIMESTAMP,
      approved_organization_id TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_identities (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE NOT NULL UNIQUE,
      status TEXT DEFAULT 'ACTIVE' NOT NULL,
      mfa_enabled BOOLEAN DEFAULT TRUE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      last_login_at TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS platform_bootstrap_tokens (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMP NOT NULL,
      used_at TIMESTAMP,
      revoked_at TIMESTAMP,
      attempt_count INTEGER DEFAULT 0 NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_permissions (
      id TEXT PRIMARY KEY,
      platform_identity_id TEXT REFERENCES platform_identities(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      permission TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personnel (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      matricule TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      gender TEXT NOT NULL,
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      national_id TEXT DEFAULT '',
      address TEXT DEFAULT '',
      function_title TEXT NOT NULL,
      department_name TEXT DEFAULT '',
      contract_type TEXT DEFAULT 'CDI' NOT NULL,
      contract_start_date TEXT DEFAULT '',
      contract_end_date TEXT DEFAULT '',
      salary TEXT DEFAULT '0.00',
      status TEXT DEFAULT 'ACTIVE' NOT NULL,
      notes TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personnel_functions (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      is_teaching BOOLEAN DEFAULT FALSE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personnel_departments (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personnel_permissions (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      personnel_id TEXT REFERENCES personnel(id) ON DELETE CASCADE NOT NULL,
      permission TEXT NOT NULL,
      granted_by_user_id TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personnel_documents (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      personnel_id TEXT REFERENCES personnel(id) ON DELETE CASCADE NOT NULL,
      title TEXT NOT NULL,
      document_type TEXT NOT NULL,
      file_url TEXT NOT NULL,
      uploaded_by_user_id TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    CREATE TABLE IF NOT EXISTS personnel_history (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE NOT NULL,
      personnel_id TEXT REFERENCES personnel(id) ON DELETE CASCADE NOT NULL,
      action TEXT NOT NULL,
      performed_by_user_id TEXT NOT NULL,
      details TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    -- Schema migrations for existing databases
    ALTER TABLE users ADD COLUMN IF NOT EXISTS key_version INTEGER DEFAULT 1 NOT NULL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS key_fingerprint TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS key_updated_at TIMESTAMP;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret TEXT DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN DEFAULT FALSE NOT NULL;
    ALTER TABLE users ALTER COLUMN organization_id DROP NOT NULL;
    ALTER TABLE sessions ALTER COLUMN organization_id DROP NOT NULL;
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS scope TEXT DEFAULT 'SCHOOL' NOT NULL;
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS platform_identity_id TEXT;
    ALTER TABLE audit_logs ALTER COLUMN organization_id DROP NOT NULL;
    ALTER TABLE teachers ADD COLUMN IF NOT EXISTS personnel_id TEXT;
    ALTER TABLE teachers ALTER COLUMN user_id DROP NOT NULL;
    ALTER TABLE activation_codes ADD COLUMN IF NOT EXISTS code_hash TEXT;
    ALTER TABLE activation_codes ADD COLUMN IF NOT EXISTS code_masked TEXT;
    ALTER TABLE activation_codes ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP;
    ALTER TABLE activation_codes ADD COLUMN IF NOT EXISTS is_revoked BOOLEAN DEFAULT FALSE NOT NULL;
    ALTER TABLE activation_codes DROP COLUMN IF EXISTS code;

    -- Eradicate fake org_platform_root if present
    UPDATE users SET organization_id = NULL WHERE organization_id = 'org_platform_root';
    UPDATE sessions SET organization_id = NULL, scope = 'PLATFORM' WHERE organization_id = 'org_platform_root';
    UPDATE audit_logs SET organization_id = NULL WHERE organization_id = 'org_platform_root';
    DELETE FROM organizations WHERE id = 'org_platform_root';

    -- Migration 0006: Platform Admin Hardening & Password Resets
    ALTER TABLE users ALTER COLUMN role DROP NOT NULL;
    UPDATE users SET role = NULL WHERE role = 'PLATFORM_ADMIN';
    ALTER TABLE password_resets ALTER COLUMN organization_id DROP NOT NULL;
    ALTER TABLE password_resets ADD COLUMN IF NOT EXISTS platform_identity_id TEXT;
    ALTER TABLE platform_permissions ADD COLUMN IF NOT EXISTS user_id TEXT;
    ALTER TABLE platform_permissions ADD COLUMN IF NOT EXISTS platform_identity_id TEXT;
    UPDATE platform_permissions pp
    SET platform_identity_id = pi.id
    FROM platform_identities pi
    WHERE pp.user_id = pi.user_id AND pp.platform_identity_id IS NULL;
    CREATE INDEX IF NOT EXISTS idx_platform_permissions_pid ON platform_permissions(platform_identity_id);
    CREATE INDEX IF NOT EXISTS idx_password_resets_pid ON password_resets(platform_identity_id);

    -- Versioned migrations tracking table
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
    );

    -- INDEXES FOR MULTI-TENANT ISOLATION & QUERY PERFORMANCE
    CREATE INDEX IF NOT EXISTS idx_users_org ON users(organization_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_activation_codes_hash ON activation_codes(code_hash);
    CREATE INDEX IF NOT EXISTS idx_students_org ON students(organization_id);
    CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id);
    CREATE INDEX IF NOT EXISTS idx_teachers_org ON teachers(organization_id);
    CREATE INDEX IF NOT EXISTS idx_classes_org ON classes(organization_id);
    CREATE INDEX IF NOT EXISTS idx_subjects_org ON subjects(organization_id);
    CREATE INDEX IF NOT EXISTS idx_invoices_org ON invoices(organization_id);
    CREATE INDEX IF NOT EXISTS idx_invoices_student ON invoices(student_id);
    CREATE INDEX IF NOT EXISTS idx_payments_org ON payments(organization_id);
    CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id);
    CREATE INDEX IF NOT EXISTS idx_receipts_number ON receipts(receipt_number);
    CREATE INDEX IF NOT EXISTS idx_journal_entries_org ON journal_entries(organization_id);
    CREATE INDEX IF NOT EXISTS idx_attendance_records_sess ON attendance_records(session_id);
    CREATE INDEX IF NOT EXISTS idx_grades_assessment ON grades(assessment_id);
    CREATE INDEX IF NOT EXISTS idx_grades_student ON grades(student_id);
    CREATE INDEX IF NOT EXISTS idx_posts_org ON posts(organization_id);
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_org ON audit_logs(organization_id);
    CREATE INDEX IF NOT EXISTS idx_school_requests_status ON school_requests(status);
    CREATE INDEX IF NOT EXISTS idx_personnel_org ON personnel(organization_id);
    CREATE INDEX IF NOT EXISTS idx_personnel_matricule ON personnel(matricule);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_idx_idempotency_org_key ON idempotency_keys(organization_id, key);

  `);

  console.log('PostgreSQL database schema initialized successfully (empty state ready).');
}
