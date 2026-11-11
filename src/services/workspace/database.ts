import type * as SQLite from 'expo-sqlite';

export const DATABASE_NAME = 'smart_workspace.db';
export const CURRENT_SCHEMA_VERSION = 5;

let dbInstance: SQLite.SQLiteDatabase | null = null;
let dbInitPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let migrationPromise: Promise<void> | null = null;

export const setDatabaseInstance = (db: SQLite.SQLiteDatabase | null): void => {
  dbInstance = db;
  dbInitPromise = db ? Promise.resolve(db) : null;
};

export const closeDatabase = async (): Promise<void> => {
  if (dbInstance) {
    if ('closeAsync' in dbInstance && typeof (dbInstance as any).closeAsync === 'function') {
      await (dbInstance as any).closeAsync();
    } else if ('closeSync' in dbInstance && typeof (dbInstance as any).closeSync === 'function') {
      (dbInstance as any).closeSync();
    }
  }
  dbInstance = null;
  dbInitPromise = null;
  migrationPromise = null;
};

export const getDatabase = async (): Promise<SQLite.SQLiteDatabase> => {
  if (dbInstance) {
    return dbInstance;
  }

  if (dbInitPromise) {
    return dbInitPromise;
  }

  dbInitPromise = (async () => {
    const SQLite = await import('expo-sqlite');
    const db = await SQLite.openDatabaseAsync(DATABASE_NAME);

    // Enable WAL and foreign keys for high performance and referential integrity
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
    `);

    await runMigrations(db);
    dbInstance = db;
    return db;
  })().catch((err) => {
    dbInitPromise = null;
    throw err;
  });

  return dbInitPromise;
};

export const runMigrations = async (db: SQLite.SQLiteDatabase): Promise<void> => {
  if (migrationPromise) {
    return migrationPromise;
  }

  migrationPromise = (async () => {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY NOT NULL,
        applied_at INTEGER NOT NULL
      );
    `);

    const currentVersionRow = await db.getFirstAsync<{ maxVersion: number | null }>(
      'SELECT MAX(version) as maxVersion FROM schema_migrations;'
    );

    const appliedVersion = currentVersionRow?.maxVersion ?? 0;

    // --- MIGRATION 1: Core Calculation Workspace ---
    if (appliedVersion < 1) {
      await db.withTransactionAsync(async () => {
        await db.execAsync(`
          CREATE TABLE IF NOT EXISTS workspace_projects (
            id TEXT PRIMARY KEY NOT NULL,
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            category TEXT DEFAULT 'general',
            is_pinned INTEGER DEFAULT 0,
            is_archived INTEGER DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          );

          CREATE TABLE IF NOT EXISTS workspace_items (
            id TEXT PRIMARY KEY NOT NULL,
            project_id TEXT NOT NULL,
            item_type TEXT NOT NULL CHECK(item_type IN ('calculation', 'note', 'summary')),
            calculator_id TEXT,
            title TEXT NOT NULL,
            inputs_json TEXT,
            results_json TEXT,
            notes TEXT DEFAULT '',
            order_index INTEGER DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS workspace_item_history (
            id TEXT PRIMARY KEY NOT NULL,
            item_id TEXT NOT NULL,
            inputs_json TEXT,
            results_json TEXT,
            notes_snapshot TEXT DEFAULT '',
            created_at INTEGER NOT NULL,
            FOREIGN KEY(item_id) REFERENCES workspace_items(id) ON DELETE CASCADE
          );

          CREATE INDEX IF NOT EXISTS idx_items_project ON workspace_items(project_id, order_index ASC);
          CREATE INDEX IF NOT EXISTS idx_history_item ON workspace_item_history(item_id, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_projects_pinned ON workspace_projects(is_pinned DESC, updated_at DESC);
        `);

        await db.runAsync(
          'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?);',
          1,
          Date.now()
        );
      });
    }

    // Defensive column verification: Ensure all workspace_projects columns exist on any upgrade path
    const projectCols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(workspace_projects);');
    const projectColNames = projectCols.map((c) => c.name);
    if (!projectColNames.includes('description')) {
      await db.execAsync("ALTER TABLE workspace_projects ADD COLUMN description TEXT DEFAULT '';");
    }
    if (!projectColNames.includes('category')) {
      await db.execAsync("ALTER TABLE workspace_projects ADD COLUMN category TEXT DEFAULT 'general';");
    }
    if (!projectColNames.includes('is_pinned')) {
      await db.execAsync("ALTER TABLE workspace_projects ADD COLUMN is_pinned INTEGER DEFAULT 0;");
    }
    if (!projectColNames.includes('is_archived')) {
      await db.execAsync("ALTER TABLE workspace_projects ADD COLUMN is_archived INTEGER DEFAULT 0;");
    }

  // --- MIGRATION 2: Smart Financial System ---
  if (appliedVersion < 2) {
    await db.withTransactionAsync(async () => {
      // 1. Categories
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS finance_categories (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          name_key TEXT,
          icon TEXT NOT NULL DEFAULT 'Tag',
          color TEXT NOT NULL DEFAULT '#6366F1',
          type TEXT NOT NULL CHECK(type IN ('expense', 'income', 'both')),
          is_custom INTEGER DEFAULT 0,
          created_at INTEGER NOT NULL
        );
      `);

      // Seed default categories
      const now = Date.now();
      const defaultCategories = [
        { id: 'cat_groceries', name: 'Groceries & Food', name_key: 'finance.categories.groceries', icon: 'ShoppingBag', color: '#10B981', type: 'expense' },
        { id: 'cat_shopping', name: 'Shopping', name_key: 'finance.categories.shopping', icon: 'ShoppingBag', color: '#6366F1', type: 'expense' },
        { id: 'cat_housing', name: 'Housing & Rent', name_key: 'finance.categories.housing', icon: 'Home', color: '#F59E0B', type: 'expense' },
        { id: 'cat_utilities', name: 'Utilities & Bills', name_key: 'finance.categories.utilities', icon: 'Zap', color: '#EC4899', type: 'expense' },
        { id: 'cat_transport', name: 'Transport & Fuel', name_key: 'finance.categories.transport', icon: 'Car', color: '#3B82F6', type: 'expense' },
        { id: 'cat_salary', name: 'Salary & Wages', name_key: 'finance.categories.salary', icon: 'Briefcase', color: '#10B981', type: 'income' },
        { id: 'cat_business', name: 'Business Income', name_key: 'finance.categories.business', icon: 'TrendingUp', color: '#059669', type: 'income' },
        { id: 'cat_investment', name: 'Investment & Dividends', name_key: 'finance.categories.investment', icon: 'PieChart', color: '#8B5CF6', type: 'income' },
        { id: 'cat_health', name: 'Health & Medical', name_key: 'finance.categories.health', icon: 'Heart', color: '#EF4444', type: 'expense' },
        { id: 'cat_education', name: 'Education', name_key: 'finance.categories.education', icon: 'BookOpen', color: '#0EA5E9', type: 'expense' },
        { id: 'cat_entertainment', name: 'Entertainment', name_key: 'finance.categories.entertainment', icon: 'Film', color: '#F97316', type: 'expense' },
        { id: 'cat_other', name: 'Other', name_key: 'finance.categories.other', icon: 'MoreHorizontal', color: '#6B7280', type: 'both' },
      ];

      for (const cat of defaultCategories) {
        await db.runAsync(
          `INSERT OR IGNORE INTO finance_categories (id, name, name_key, icon, color, type, is_custom, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?);`,
          cat.id, cat.name, cat.name_key, cat.icon, cat.color, cat.type, now
        );
      }

      // 2. People & Entities
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS finance_people (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          phone TEXT,
          email TEXT,
          address TEXT DEFAULT '',
          role TEXT NOT NULL CHECK(role IN ('friend', 'family', 'customer', 'vendor', 'supplier', 'business_contact', 'other')),
          currency_preference TEXT NOT NULL DEFAULT 'INR',
          is_active INTEGER NOT NULL DEFAULT 1,
          notes TEXT DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_people_role ON finance_people(role);
        CREATE INDEX IF NOT EXISTS idx_people_name ON finance_people(name);

        -- 3. Purchases Header
        CREATE TABLE IF NOT EXISTS finance_purchases (
          id TEXT PRIMARY KEY NOT NULL,
          project_id TEXT,
          vendor_id TEXT,
          title TEXT NOT NULL,
          subtotal INTEGER NOT NULL CHECK(subtotal >= 0),
          discount_amount INTEGER NOT NULL DEFAULT 0 CHECK(discount_amount >= 0),
          tax_amount INTEGER NOT NULL DEFAULT 0 CHECK(tax_amount >= 0),
          final_payable_amount INTEGER NOT NULL CHECK(final_payable_amount >= 0),
          credit_adjustment_amount INTEGER NOT NULL DEFAULT 0 CHECK(credit_adjustment_amount >= 0),
          refund_amount INTEGER NOT NULL DEFAULT 0 CHECK(refund_amount >= 0),
          currency_code TEXT NOT NULL DEFAULT 'INR',
          category_id TEXT,
          purchase_date INTEGER NOT NULL,
          due_date INTEGER,
          status TEXT NOT NULL CHECK(status IN ('unpaid', 'partially_paid', 'paid', 'overpaid', 'refunded', 'overdue', 'cancelled')),
          notes TEXT DEFAULT '',
          receipt_uri TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
          FOREIGN KEY(vendor_id) REFERENCES finance_people(id) ON DELETE SET NULL,
          FOREIGN KEY(category_id) REFERENCES finance_categories(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_purchases_project ON finance_purchases(project_id, purchase_date DESC);
        CREATE INDEX IF NOT EXISTS idx_purchases_vendor ON finance_purchases(vendor_id);
        CREATE INDEX IF NOT EXISTS idx_purchases_status ON finance_purchases(status);
        CREATE INDEX IF NOT EXISTS idx_purchases_currency ON finance_purchases(currency_code);

        -- 4. Purchase Items
        CREATE TABLE IF NOT EXISTS finance_purchase_items (
          id TEXT PRIMARY KEY NOT NULL,
          purchase_id TEXT NOT NULL,
          name TEXT NOT NULL,
          quantity REAL NOT NULL DEFAULT 1.0 CHECK(quantity > 0),
          unit_price INTEGER NOT NULL CHECK(unit_price >= 0),
          subtotal INTEGER NOT NULL CHECK(subtotal >= 0),
          currency_code TEXT NOT NULL DEFAULT 'INR',
          notes TEXT DEFAULT '',
          FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON finance_purchase_items(purchase_id);

        -- 5. Payments (with Reversal & Auditability)
        CREATE TABLE IF NOT EXISTS finance_payments (
          id TEXT PRIMARY KEY NOT NULL,
          project_id TEXT,
          purchase_id TEXT,
          person_id TEXT,
          direction TEXT NOT NULL CHECK(direction IN ('outgoing', 'incoming')),
          amount INTEGER NOT NULL CHECK(amount > 0),
          currency_code TEXT NOT NULL DEFAULT 'INR',
          payment_date INTEGER NOT NULL,
          payment_method TEXT NOT NULL CHECK(payment_method IN ('cash', 'upi', 'bank_transfer', 'debit_card', 'credit_card', 'cheque', 'other')),
          status TEXT NOT NULL DEFAULT 'valid' CHECK(status IN ('valid', 'refunded', 'reversed', 'void')),
          reference_no TEXT,
          reversal_of_id TEXT,
          reversal_reason TEXT,
          notes TEXT DEFAULT '',
          receipt_uri TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
          FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE SET NULL,
          FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL,
          FOREIGN KEY(reversal_of_id) REFERENCES finance_payments(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_payments_purchase ON finance_payments(purchase_id, payment_date DESC);
        CREATE INDEX IF NOT EXISTS idx_payments_person ON finance_payments(person_id, payment_date DESC);
        CREATE INDEX IF NOT EXISTS idx_payments_project ON finance_payments(project_id);
        CREATE INDEX IF NOT EXISTS idx_payments_status ON finance_payments(status);

        -- 6. Transactions
        CREATE TABLE IF NOT EXISTS finance_transactions (
          id TEXT PRIMARY KEY NOT NULL,
          project_id TEXT,
          person_id TEXT,
          category_id TEXT,
          recurring_rule_id TEXT,
          title TEXT NOT NULL,
          description TEXT DEFAULT '',
          amount INTEGER NOT NULL CHECK(amount > 0),
          currency_code TEXT NOT NULL DEFAULT 'INR',
          transaction_date INTEGER NOT NULL,
          type TEXT NOT NULL CHECK(type IN (
            'income', 'expense', 'purchase', 'payment', 'money_given',
            'money_received', 'receivable', 'payable', 'refund', 'transfer'
          )),
          payment_method TEXT NOT NULL CHECK(payment_method IN ('cash', 'upi', 'bank_transfer', 'debit_card', 'credit_card', 'cheque', 'other')),
          from_account TEXT,
          to_account TEXT,
          reference_no TEXT,
          receipt_uri TEXT,
          notes TEXT DEFAULT '',
          is_void INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
          FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL,
          FOREIGN KEY(category_id) REFERENCES finance_categories(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_trans_proj ON finance_transactions(project_id, transaction_date DESC);
        CREATE INDEX IF NOT EXISTS idx_trans_type ON finance_transactions(type, is_void);
        CREATE INDEX IF NOT EXISTS idx_trans_currency ON finance_transactions(currency_code);

        -- 7. People Ledger Entries (Audit Ledger)
        CREATE TABLE IF NOT EXISTS finance_ledger_entries (
          id TEXT PRIMARY KEY NOT NULL,
          person_id TEXT NOT NULL,
          transaction_id TEXT,
          payment_id TEXT,
          purchase_id TEXT,
          direction TEXT NOT NULL CHECK(direction IN ('credit', 'debit')),
          amount INTEGER NOT NULL CHECK(amount > 0),
          currency_code TEXT NOT NULL DEFAULT 'INR',
          entry_date INTEGER NOT NULL,
          description TEXT NOT NULL,
          is_void INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL,
          FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE CASCADE,
          FOREIGN KEY(transaction_id) REFERENCES finance_transactions(id) ON DELETE SET NULL,
          FOREIGN KEY(payment_id) REFERENCES finance_payments(id) ON DELETE SET NULL,
          FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_ledger_person ON finance_ledger_entries(person_id, entry_date DESC);
        CREATE INDEX IF NOT EXISTS idx_ledger_currency ON finance_ledger_entries(currency_code);

        -- 8. Reminders & Due Dates
        CREATE TABLE IF NOT EXISTS finance_reminders (
          id TEXT PRIMARY KEY NOT NULL,
          project_id TEXT,
          person_id TEXT,
          purchase_id TEXT,
          transaction_id TEXT,
          recurring_rule_id TEXT,
          title TEXT NOT NULL,
          description TEXT DEFAULT '',
          amount INTEGER CHECK(amount >= 0),
          currency_code TEXT NOT NULL DEFAULT 'INR',
          due_date INTEGER NOT NULL,
          reminder_time INTEGER NOT NULL,
          type TEXT NOT NULL CHECK(type IN ('payment_due', 'money_collection', 'bill_payment', 'purchase_followup', 'custom')),
          repeat_frequency TEXT NOT NULL CHECK(repeat_frequency IN ('none', 'daily', 'weekly', 'monthly', 'yearly', 'custom')),
          custom_interval_days INTEGER,
          status TEXT NOT NULL DEFAULT 'upcoming',
          is_completed INTEGER DEFAULT 0,
          completed_at INTEGER,
          snoozed_until INTEGER,
          is_notification_enabled INTEGER NOT NULL DEFAULT 1,
          notification_id TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
          FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL,
          FOREIGN KEY(purchase_id) REFERENCES finance_purchases(id) ON DELETE SET NULL,
          FOREIGN KEY(transaction_id) REFERENCES finance_transactions(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_reminders_due ON finance_reminders(is_completed, due_date ASC);
        CREATE INDEX IF NOT EXISTS idx_reminders_project ON finance_reminders(project_id);

        -- 9. Recurring Rules
        CREATE TABLE IF NOT EXISTS finance_recurring_rules (
          id TEXT PRIMARY KEY NOT NULL,
          project_id TEXT,
          title TEXT NOT NULL,
          amount INTEGER NOT NULL CHECK(amount > 0),
          currency_code TEXT NOT NULL DEFAULT 'INR',
          type TEXT NOT NULL CHECK(type IN ('expense', 'income', 'payment', 'reminder')),
          category_id TEXT,
          person_id TEXT,
          payment_method TEXT,
          frequency TEXT NOT NULL CHECK(frequency IN ('daily', 'weekly', 'monthly', 'yearly', 'custom')),
          interval_count INTEGER DEFAULT 1,
          start_date INTEGER NOT NULL,
          end_date INTEGER,
          last_generated_at INTEGER,
          is_active INTEGER DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY(project_id) REFERENCES workspace_projects(id) ON DELETE SET NULL,
          FOREIGN KEY(category_id) REFERENCES finance_categories(id) ON DELETE SET NULL,
          FOREIGN KEY(person_id) REFERENCES finance_people(id) ON DELETE SET NULL
        );
      `);

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?);',
        2,
        Date.now()
      );
    });
  }

  // --- MIGRATION 3: People Directory & Individual Ledger Enhancements ---
  if (appliedVersion < 3) {
    await db.withTransactionAsync(async () => {
      const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(finance_people);');
      const colNames = columns.map((c) => c.name);

      if (!colNames.includes('address')) {
        await db.execAsync("ALTER TABLE finance_people ADD COLUMN address TEXT DEFAULT '';");
      }
      if (!colNames.includes('currency_preference')) {
        await db.execAsync("ALTER TABLE finance_people ADD COLUMN currency_preference TEXT NOT NULL DEFAULT 'INR';");
      }
      if (!colNames.includes('is_active')) {
        await db.execAsync("ALTER TABLE finance_people ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;");
      }

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?);',
        3,
        Date.now()
      );
    });
  }

  // --- MIGRATION 4: Reminders, Due Dates, Snooze & Notification Management ---
  if (appliedVersion < 4) {
    await db.withTransactionAsync(async () => {
      const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(finance_reminders);');
      const colNames = columns.map((c) => c.name);

      if (!colNames.includes('status')) {
        await db.execAsync("ALTER TABLE finance_reminders ADD COLUMN status TEXT NOT NULL DEFAULT 'upcoming';");
      }
      if (!colNames.includes('snoozed_until')) {
        await db.execAsync("ALTER TABLE finance_reminders ADD COLUMN snoozed_until INTEGER;");
      }
      if (!colNames.includes('completed_at')) {
        await db.execAsync("ALTER TABLE finance_reminders ADD COLUMN completed_at INTEGER;");
      }
      if (!colNames.includes('is_notification_enabled')) {
        await db.execAsync("ALTER TABLE finance_reminders ADD COLUMN is_notification_enabled INTEGER NOT NULL DEFAULT 1;");
      }

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?);',
        4,
        Date.now()
      );
    });
  }

  // --- MIGRATION 5: Strict Separation of Credit Adjustments from Cash Refunds ---
  if (appliedVersion < 5) {
    await db.withTransactionAsync(async () => {
      const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(finance_purchases);');
      const colNames = columns.map((c) => c.name);

      if (!colNames.includes('credit_adjustment_amount')) {
        await db.execAsync("ALTER TABLE finance_purchases ADD COLUMN credit_adjustment_amount INTEGER NOT NULL DEFAULT 0;");
        // Populate credit_adjustment_amount deterministically by subtracting any incoming cash refunds from legacy refund_amount
        await db.execAsync(`
          UPDATE finance_purchases
          SET credit_adjustment_amount = MAX(0, refund_amount - COALESCE((
            SELECT SUM(amount)
            FROM finance_payments
            WHERE purchase_id = finance_purchases.id
              AND direction = 'incoming'
              AND status = 'valid'
          ), 0));
        `);
      }

      await db.runAsync(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?);',
        5,
        Date.now()
      );
    });
  }
  })();

  try {
    await migrationPromise;
  } finally {
    migrationPromise = null;
  }
};
