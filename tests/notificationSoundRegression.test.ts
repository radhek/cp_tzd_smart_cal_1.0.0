import test from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import {
  NotificationService,
  ExpoNotificationAdapter,
  MockNotificationAdapter,
  REMINDERS_CHANNEL_ID,
  UPGRADED_REMINDER_CHANNEL_ID,
} from '../src/services/finance/notificationService';
import { FinanceReminder } from '../src/types/finance';
import { FinanceRepository } from '../src/services/finance/financeRepository';
import { runMigrations, setDatabaseInstance, closeDatabase } from '../src/services/workspace/database';

function createExpoSqliteAdapter(syncDb: DatabaseSync) {
  return {
    execAsync: async (sql: string) => {
      syncDb.exec(sql);
    },
    getFirstAsync: async <T>(sql: string, ...params: any[]): Promise<T | null> => {
      const stmt = syncDb.prepare(sql);
      const row = stmt.get(...params);
      return (row as T) ?? null;
    },
    getAllAsync: async <T>(sql: string, ...params: any[]): Promise<T[]> => {
      const stmt = syncDb.prepare(sql);
      return stmt.all(...params) as T[];
    },
    runAsync: async (sql: string, ...params: any[]) => {
      const stmt = syncDb.prepare(sql);
      const info = stmt.run(...params);
      return {
        changes: Number(info.changes),
        lastInsertRowId: Number(info.lastInsertRowid),
      };
    },
    withTransactionAsync: async <T>(action: () => Promise<T>): Promise<T> => {
      syncDb.exec('BEGIN TRANSACTION;');
      try {
        const result = await action();
        syncDb.exec('COMMIT;');
        return result;
      } catch (err) {
        try {
          syncDb.exec('ROLLBACK;');
        } catch {
          // ignore
        }
        throw err;
      }
    },
  };
}

async function setupFreshTestDatabase(): Promise<{ syncDb: DatabaseSync; adapter: any }> {
  const syncDb = new DatabaseSync(':memory:');
  syncDb.exec('PRAGMA foreign_keys = ON;');
  syncDb.exec('PRAGMA journal_mode = WAL;');
  const adapter = createExpoSqliteAdapter(syncDb);
  await runMigrations(adapter as any);
  setDatabaseInstance(adapter as any);
  return { syncDb, adapter };
}

test('NOTIFICATION REGRESSION 1: Schedule a reminder with default notification sound passes sound: true and valid payload', async () => {
  const mockAdapter = new MockNotificationAdapter();
  NotificationService.setAdapter(mockAdapter);

  const futureTime = Date.now() + 3600000;
  const reminder: FinanceReminder = {
    id: 'notif_rem_1',
    title: 'Electricity Bill',
    description: 'Pay before midnight',
    amount: 150000, // 1500.00
    currencyCode: 'INR',
    dueDate: futureTime,
    reminderTime: futureTime,
    type: 'bill_payment',
    repeatFrequency: 'none',
    status: 'upcoming',
    isCompleted: false,
    isNotificationEnabled: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const notifId = await NotificationService.scheduleReminderNotification(reminder);
  assert.ok(notifId, 'Notification should be scheduled');

  const scheduled = mockAdapter.getScheduledMap().get(notifId);
  assert.ok(scheduled, 'Scheduled notification entry must exist');
  assert.strictEqual(scheduled.title, 'Electricity Bill');
  assert.ok(scheduled.body.includes('1,500.00'));
  assert.ok(scheduled.body.includes('Pay before midnight'));
  assert.strictEqual(scheduled.triggerDate, futureTime);
  assert.strictEqual(scheduled.data?.reminderId, 'notif_rem_1');
  assert.strictEqual(scheduled.data?.type, 'bill_payment');
});

test('NOTIFICATION REGRESSION 2: Schedule a reminder with notifications disabled returns null and schedules nothing', async () => {
  const mockAdapter = new MockNotificationAdapter();
  NotificationService.setAdapter(mockAdapter);

  const futureTime = Date.now() + 3600000;
  const reminder: FinanceReminder = {
    id: 'notif_rem_2',
    title: 'Silent Follow-up',
    description: 'No notification requested',
    amount: 50000,
    currencyCode: 'INR',
    dueDate: futureTime,
    reminderTime: futureTime,
    type: 'purchase_followup',
    repeatFrequency: 'none',
    status: 'upcoming',
    isCompleted: false,
    isNotificationEnabled: false, // Disabled
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const notifId = await NotificationService.scheduleReminderNotification(reminder);
  assert.strictEqual(notifId, null, 'Disabled notification must return null');
  assert.strictEqual(mockAdapter.getScheduledMap().size, 0, 'No notification should be in adapter');
});

test('NOTIFICATION REGRESSION 3 & 4: Verify notification title, body, and scheduled trigger date/time precision', async () => {
  const mockAdapter = new MockNotificationAdapter();
  NotificationService.setAdapter(mockAdapter);

  const triggerTime = Date.now() + 7200000;
  const reminder: FinanceReminder = {
    id: 'notif_rem_3',
    title: 'Supplier Balance Clearance',
    description: 'Invoice #98234',
    amount: 854000,
    currencyCode: 'USD',
    dueDate: triggerTime,
    reminderTime: triggerTime,
    type: 'payment_due',
    repeatFrequency: 'none',
    status: 'upcoming',
    isCompleted: false,
    isNotificationEnabled: true,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const notifId = await NotificationService.scheduleReminderNotification(reminder);
  assert.ok(notifId);

  const scheduled = mockAdapter.getScheduledMap().get(notifId);
  assert.ok(scheduled);
  assert.strictEqual(scheduled.title, 'Supplier Balance Clearance');
  assert.ok(scheduled.body.includes('8,540.00'));
  assert.ok(scheduled.body.includes('Invoice #98234'));
  assert.strictEqual(scheduled.triggerDate, triggerTime);
});

test('NOTIFICATION REGRESSION 5: ExpoNotificationAdapter on fresh Android sets channel WITHOUT sound: "default"', async () => {
  const channelCalls: { channelId: string; config: any }[] = [];
  const scheduledCalls: any[] = [];
  const loggedErrors: string[] = [];

  // Simulated expo-notifications native module with native error checks
  const fakeExpoNotifications = {
    AndroidImportance: { HIGH: 4, DEFAULT: 3 },
    SchedulableTriggerInputTypes: { DATE: 'date' },
    getPermissionsAsync: async () => ({ status: 'granted' }),
    requestPermissionsAsync: async () => ({ status: 'granted' }),
    getNotificationChannelAsync: async (_channelId: string) => {
      // Channel does not exist initially on fresh install
      return null;
    },
    setNotificationChannelAsync: async (channelId: string, config: any) => {
      // Mimic native Android NotificationChannelManagerModule.kt check:
      // If config.sound is a string (e.g. 'default'), it checks if res/raw/default.wav exists.
      if (typeof config.sound === 'string') {
        loggedErrors.push(
          `expo-notifications: Custom sound '${config.sound}' not found in native app. Make sure the sound file is included in the expo-notifications config plugin sounds array.`
        );
      }
      channelCalls.push({ channelId, config });
      return {
        id: channelId,
        name: config.name,
        importance: config.importance,
        sound: config.sound === undefined ? 'default' : null,
      };
    },
    scheduleNotificationAsync: async (request: any) => {
      scheduledCalls.push(request);
      return 'native_notif_101';
    },
  };

  const adapter = new ExpoNotificationAdapter(fakeExpoNotifications);
  adapter.setForceAndroidForTesting(true);

  const futureTime = Date.now() + 1000000;
  const resultId = await adapter.scheduleNotificationAsync({
    title: 'Tax Payment Due',
    body: '₹50,000.00',
    triggerDate: futureTime,
  });

  assert.strictEqual(resultId, 'native_notif_101');
  assert.strictEqual(loggedErrors.length, 0, 'Zero custom sound errors must be logged');
  assert.strictEqual(channelCalls.length, 1, 'Exactly one channel created');
  assert.strictEqual(channelCalls[0].channelId, REMINDERS_CHANNEL_ID);
  assert.strictEqual(
    channelCalls[0].config.sound,
    undefined,
    'Channel sound MUST be undefined (omitted) so Android applies Settings.System.DEFAULT_NOTIFICATION_URI'
  );
  assert.strictEqual(channelCalls[0].config.importance, 4);
  assert.strictEqual(channelCalls[0].config.enableVibrate, true);

  assert.strictEqual(scheduledCalls.length, 1);
  assert.strictEqual(scheduledCalls[0].content.sound, true, 'Scheduled content sound must be boolean true');
  assert.strictEqual(scheduledCalls[0].content.channelId, REMINDERS_CHANNEL_ID);
});

test('NOTIFICATION REGRESSION 6: ExpoNotificationAdapter upgrades channel if legacy channel was created with sound: null', async () => {
  const channelCalls: { channelId: string; config: any }[] = [];
  const scheduledCalls: any[] = [];
  const loggedErrors: string[] = [];

  // Simulated device where 'reminders' was already created under the previous bug (sound = null)
  const fakeExpoNotifications = {
    AndroidImportance: { HIGH: 4, DEFAULT: 3 },
    SchedulableTriggerInputTypes: { DATE: 'date' },
    getPermissionsAsync: async () => ({ status: 'granted' }),
    requestPermissionsAsync: async () => ({ status: 'granted' }),
    getNotificationChannelAsync: async (channelId: string) => {
      if (channelId === REMINDERS_CHANNEL_ID) {
        // Buggy channel on physical device: sound is null (silent) because sound: 'default' was passed previously
        return {
          id: REMINDERS_CHANNEL_ID,
          name: 'Finance & Due Date Reminders',
          importance: 4,
          sound: null, // Silent due to bug!
        };
      }
      return null;
    },
    setNotificationChannelAsync: async (channelId: string, config: any) => {
      if (typeof config.sound === 'string') {
        loggedErrors.push(
          `expo-notifications: Custom sound '${config.sound}' not found in native app.`
        );
      }
      channelCalls.push({ channelId, config });
      return {
        id: channelId,
        name: config.name,
        importance: config.importance,
        sound: config.sound === undefined ? 'default' : null,
      };
    },
    scheduleNotificationAsync: async (request: any) => {
      scheduledCalls.push(request);
      return 'native_notif_upgrade';
    },
  };

  const adapter = new ExpoNotificationAdapter(fakeExpoNotifications);
  adapter.setForceAndroidForTesting(true);

  const futureTime = Date.now() + 1000000;
  const resultId = await adapter.scheduleNotificationAsync({
    title: 'Vendor Bill',
    body: '₹20,000.00',
    triggerDate: futureTime,
  });

  assert.strictEqual(resultId, 'native_notif_upgrade');
  assert.strictEqual(loggedErrors.length, 0, 'No sound warning should be emitted');
  assert.strictEqual(adapter.getActiveChannelId(), UPGRADED_REMINDER_CHANNEL_ID);

  // Verifies upgraded channel 'finance_reminders' is configured with default sound
  const upgradedCall = channelCalls.find((c) => c.channelId === UPGRADED_REMINDER_CHANNEL_ID);
  assert.ok(upgradedCall, 'Upgraded channel must be created');
  assert.strictEqual(upgradedCall.config.sound, undefined, 'Upgraded channel omits sound so Android assigns default');

  // Verifies legacy channel is also safely updated without sound: 'default' so pending notifications remain valid
  const legacyCall = channelCalls.find((c) => c.channelId === REMINDERS_CHANNEL_ID);
  assert.ok(legacyCall, 'Legacy channel must be preserved for compatibility');
  assert.strictEqual(legacyCall.config.sound, undefined, 'Legacy channel must not pass sound: "default"');

  // Verifies new schedule targets the upgraded audible channel
  assert.strictEqual(scheduledCalls[0].content.channelId, UPGRADED_REMINDER_CHANNEL_ID);
  assert.strictEqual(scheduledCalls[0].content.sound, true);
});

test('NOTIFICATION REGRESSION 7: iOS notification configuration uses sound: true without custom sound warnings', async () => {
  const scheduledCalls: any[] = [];
  const loggedErrors: string[] = [];

  const fakeExpoNotifications = {
    SchedulableTriggerInputTypes: { DATE: 'date' },
    getPermissionsAsync: async () => ({ status: 'granted' }),
    requestPermissionsAsync: async () => ({ status: 'granted' }),
    scheduleNotificationAsync: async (request: any) => {
      // Mimic iOS SchedulerModule.swift:
      // If sound is a string and not in bundle, iOS logs error.
      // If sound is boolean true, iOS uses UNNotificationSound.default without warning.
      if (typeof request.content.sound === 'string' && request.content.sound !== 'default') {
        loggedErrors.push(
          `expo-notifications: Custom sound '${request.content.sound}' not found in native app.`
        );
      }
      scheduledCalls.push(request);
      return 'ios_notif_202';
    },
  };

  const adapter = new ExpoNotificationAdapter(fakeExpoNotifications);
  // Do not force Android (tests iOS / non-Android branch)

  const futureTime = Date.now() + 1000000;
  const resultId = await adapter.scheduleNotificationAsync({
    title: 'Salary Credit Due',
    body: '₹75,000.00',
    triggerDate: futureTime,
  });

  assert.strictEqual(resultId, 'ios_notif_202');
  assert.strictEqual(loggedErrors.length, 0);
  assert.strictEqual(scheduledCalls.length, 1);
  assert.strictEqual(scheduledCalls[0].content.sound, true, 'iOS notification content must have sound: true');
  assert.strictEqual(scheduledCalls[0].content.title, 'Salary Credit Due');
});

test('NOTIFICATION REGRESSION 8: Reminder creation via FinanceRepository schedules notification and keeps reminders intact', async () => {
  await setupFreshTestDatabase();
  const mockAdapter = new MockNotificationAdapter();
  NotificationService.setAdapter(mockAdapter);

  const futureTime = Date.now() + 5000000;

  // Create real reminder in repository
  const reminder = await FinanceRepository.createReminder({
    title: 'Client Payment',
    description: 'Check wire status',
    amount: 250000,
    currencyCode: 'INR',
    dueDate: futureTime,
    reminderTime: futureTime,
    type: 'money_collection',
    repeatFrequency: 'none',
    isNotificationEnabled: true,
  });

  assert.ok(reminder.id);
  assert.strictEqual(reminder.type, 'money_collection');
  assert.strictEqual(reminder.isNotificationEnabled, true);
  assert.ok(reminder.notificationId, 'Repository should assign notificationId after scheduling');

  // Verify adapter has the scheduled notification
  const scheduled = mockAdapter.getScheduledMap().get(reminder.notificationId!);
  assert.ok(scheduled);
  assert.strictEqual(scheduled.title, 'Client Payment');
  assert.strictEqual(scheduled.data?.reminderId, reminder.id);
  assert.strictEqual(scheduled.data?.type, 'money_collection');

  // Verify database record has notification_id
  const row = await FinanceRepository.getReminderById(reminder.id);
  assert.ok(row);
  assert.strictEqual(row.notificationId, reminder.notificationId);
  assert.strictEqual(row.type, 'money_collection');
  assert.strictEqual(row.isNotificationEnabled, true);

  // Close database safely
  await closeDatabase();
});
