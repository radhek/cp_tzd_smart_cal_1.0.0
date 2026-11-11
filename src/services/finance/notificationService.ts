import { FinanceReminder } from '../../types/finance';
import { formatCurrency } from '../../utils/currencyUtils';

export const REMINDERS_CHANNEL_ID = 'reminders';
export const UPGRADED_REMINDER_CHANNEL_ID = 'finance_reminders';

const isAndroidDevice = (): boolean => {
  try {
    // Avoid importing react-native at module level for test runner compatibility
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Platform } = require('react-native');
    return Platform?.OS === 'android';
  } catch {
    return false;
  }
};

export interface ScheduleNotificationParams {
  id?: string;
  title: string;
  body: string;
  triggerDate: number; // timestamp in ms
  data?: Record<string, any>;
  channelId?: string;
}

export interface INotificationAdapter {
  isAvailable(): boolean;
  getPermissionsAsync(): Promise<boolean>;
  requestPermissionsAsync(): Promise<boolean>;
  scheduleNotificationAsync(params: ScheduleNotificationParams): Promise<string | null>;
  cancelScheduledNotificationAsync(notificationId: string): Promise<boolean>;
  getAllScheduledNotificationIdsAsync(): Promise<string[]>;
  cancelAllScheduledNotificationsAsync(): Promise<boolean>;
}

/**
 * In-memory Mock Adapter for automated tests and non-native environments.
 */
export class MockNotificationAdapter implements INotificationAdapter {
  private permissionsGranted = true;
  private scheduled = new Map<string, ScheduleNotificationParams>();
  private idCounter = 1;

  setPermissions(granted: boolean) {
    this.permissionsGranted = granted;
  }

  isAvailable(): boolean {
    return true;
  }

  async getPermissionsAsync(): Promise<boolean> {
    return this.permissionsGranted;
  }

  async requestPermissionsAsync(): Promise<boolean> {
    return this.permissionsGranted;
  }

  async scheduleNotificationAsync(params: ScheduleNotificationParams): Promise<string | null> {
    if (!this.permissionsGranted) {
      return null;
    }
    const id = params.id || `mock_notif_${this.idCounter++}`;
    this.scheduled.set(id, { ...params, id });
    return id;
  }

  async cancelScheduledNotificationAsync(notificationId: string): Promise<boolean> {
    return this.scheduled.delete(notificationId);
  }

  async getAllScheduledNotificationIdsAsync(): Promise<string[]> {
    return Array.from(this.scheduled.keys());
  }

  async cancelAllScheduledNotificationsAsync(): Promise<boolean> {
    this.scheduled.clear();
    return true;
  }

  getScheduledMap(): Map<string, ScheduleNotificationParams> {
    return this.scheduled;
  }
}

/**
 * Production Expo Notification Adapter using expo-notifications.
 */
export class ExpoNotificationAdapter implements INotificationAdapter {
  private hasInitializedChannel = false;
  private NotificationsModule: any = null;
  private activeChannelId: string = REMINDERS_CHANNEL_ID;
  private forceAndroidForTesting = false;

  constructor(notificationsModule?: any) {
    if (notificationsModule) {
      this.NotificationsModule = notificationsModule;
    } else {
      this.loadExpoNotifications();
    }
  }

  setForceAndroidForTesting(enabled: boolean) {
    this.forceAndroidForTesting = enabled;
  }

  resetChannelStateForTesting() {
    this.hasInitializedChannel = false;
    this.activeChannelId = REMINDERS_CHANNEL_ID;
  }

  getActiveChannelId(): string {
    return this.activeChannelId;
  }

  private loadExpoNotifications() {
    try {
      // Dynamic require ensures no crash if run in node/ssr environments
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      this.NotificationsModule = require('expo-notifications');
      if (this.NotificationsModule?.setNotificationHandler) {
        this.NotificationsModule.setNotificationHandler({
          handleNotification: async () => ({
            shouldShowAlert: true,
            shouldPlaySound: true,
            shouldSetBadge: false,
          }),
        });
      }
    } catch {
      this.NotificationsModule = null;
    }
  }

  isAvailable(): boolean {
    return !!this.NotificationsModule;
  }

  async ensureAndroidChannel(): Promise<string> {
    if (this.hasInitializedChannel) {
      return this.activeChannelId;
    }
    if ((!isAndroidDevice() && !this.forceAndroidForTesting) || !this.NotificationsModule) {
      return this.activeChannelId;
    }
    try {
      let targetChannelId = REMINDERS_CHANNEL_ID;

      // Check whether legacy channel 'reminders' exists and what its sound status is
      if (typeof this.NotificationsModule.getNotificationChannelAsync === 'function') {
        try {
          const existingChannel = await this.NotificationsModule.getNotificationChannelAsync(REMINDERS_CHANNEL_ID);
          // On Android API 26+, if 'reminders' was previously created with the buggy sound='default',
          // Android OS set channel.sound to null (silent). Because Android channel sound settings are immutable
          // once created, calling setNotificationChannelAsync with the same ID will NOT restore sound.
          // In that case, we must use an upgraded channel ID ('finance_reminders') to ensure audible alerts.
          if (existingChannel && existingChannel.sound === null) {
            targetChannelId = UPGRADED_REMINDER_CHANNEL_ID;
          }
        } catch {
          // Fall back to targetChannelId
        }
      }

      // Configure the target channel with system default sound by omitting the 'sound' property.
      // NOTE: In expo-notifications on Android, omitting 'sound' tells createSoundUriFromArguments
      // to assign Settings.System.DEFAULT_NOTIFICATION_URI (the native default sound) and customSoundExists returns true.
      // Passing sound: 'default' was the bug that searched for a non-existent res/raw/default.wav.
      await this.NotificationsModule.setNotificationChannelAsync(targetChannelId, {
        name: 'Finance & Due Date Reminders',
        importance: this.NotificationsModule.AndroidImportance?.HIGH ?? 4,
        enableVibrate: true,
      });

      // If we upgraded to UPGRADED_REMINDER_CHANNEL_ID, also update REMINDERS_CHANNEL_ID without sound='default'
      // so any pending notifications previously scheduled under 'reminders' still fire without missing channel errors.
      if (targetChannelId !== REMINDERS_CHANNEL_ID) {
        try {
          await this.NotificationsModule.setNotificationChannelAsync(REMINDERS_CHANNEL_ID, {
            name: 'Finance & Due Date Reminders (Legacy)',
            importance: this.NotificationsModule.AndroidImportance?.HIGH ?? 4,
            enableVibrate: true,
          });
        } catch {
          // Best effort legacy channel update
        }
      }

      this.activeChannelId = targetChannelId;
      this.hasInitializedChannel = true;
      return targetChannelId;
    } catch {
      // Gracefully continue without throwing
      return this.activeChannelId;
    }
  }

  async getPermissionsAsync(): Promise<boolean> {
    if (!this.NotificationsModule) return false;
    try {
      const { status } = await this.NotificationsModule.getPermissionsAsync();
      return status === 'granted';
    } catch {
      return false;
    }
  }

  async requestPermissionsAsync(): Promise<boolean> {
    if (!this.NotificationsModule) return false;
    try {
      const { status } = await this.NotificationsModule.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      return status === 'granted';
    } catch {
      return false;
    }
  }

  async scheduleNotificationAsync(params: ScheduleNotificationParams): Promise<string | null> {
    if (!this.NotificationsModule) return null;
    try {
      const hasPerm = await this.getPermissionsAsync();
      if (!hasPerm) {
        const granted = await this.requestPermissionsAsync();
        if (!granted) return null;
      }

      await this.ensureAndroidChannel();

      // Ensure trigger date is in the future
      const now = Date.now();
      if (params.triggerDate <= now) {
        return null; // Cannot schedule notifications in the past
      }

      const channelId = params.channelId || this.activeChannelId;

      const identifier = await this.NotificationsModule.scheduleNotificationAsync({
        content: {
          title: params.title,
          body: params.body,
          data: params.data || {},
          sound: true, // Device normal default sound on iOS; on Android 8+ the notification channel governs sound
          channelId,
        },
        trigger: {
          type: this.NotificationsModule.SchedulableTriggerInputTypes?.DATE ?? 'date',
          date: new Date(params.triggerDate),
        },
      });

      return identifier;
    } catch {
      return null;
    }
  }

  async cancelScheduledNotificationAsync(notificationId: string): Promise<boolean> {
    if (!this.NotificationsModule || !notificationId) return false;
    try {
      await this.NotificationsModule.cancelScheduledNotificationAsync(notificationId);
      return true;
    } catch {
      return false;
    }
  }

  async getAllScheduledNotificationIdsAsync(): Promise<string[]> {
    if (!this.NotificationsModule) return [];
    try {
      const scheduled = await this.NotificationsModule.getAllScheduledNotificationsAsync();
      return scheduled.map((item: any) => item.identifier);
    } catch {
      return [];
    }
  }

  async cancelAllScheduledNotificationsAsync(): Promise<boolean> {
    if (!this.NotificationsModule) return false;
    try {
      await this.NotificationsModule.cancelAllScheduledNotificationsAsync();
      return true;
    } catch {
      return false;
    }
  }
}

export class NotificationService {
  private static adapter: INotificationAdapter = new ExpoNotificationAdapter();

  static setAdapter(adapter: INotificationAdapter) {
    this.adapter = adapter;
  }

  static getAdapter(): INotificationAdapter {
    return this.adapter;
  }

  static getActiveChannelId(): string {
    if (this.adapter instanceof ExpoNotificationAdapter) {
      return this.adapter.getActiveChannelId();
    }
    return REMINDERS_CHANNEL_ID;
  }

  static async requestPermissions(): Promise<boolean> {
    try {
      return await this.adapter.requestPermissionsAsync();
    } catch {
      return false;
    }
  }

  static async hasPermissions(): Promise<boolean> {
    try {
      return await this.adapter.getPermissionsAsync();
    } catch {
      return false;
    }
  }

  /**
   * Schedules a device local notification for a FinanceReminder.
   * Never throws; if permissions are denied or scheduling fails, returns null.
   */
  static async scheduleReminderNotification(reminder: FinanceReminder): Promise<string | null> {
    if (!reminder.isNotificationEnabled) {
      return null;
    }

    const triggerTime = reminder.snoozedUntil || reminder.reminderTime;
    const now = Date.now();
    if (triggerTime <= now) {
      return null;
    }

    const bodyParts: string[] = [];
    if (reminder.amount && reminder.amount > 0) {
      bodyParts.push(formatCurrency(reminder.amount, reminder.currencyCode));
    }
    if (reminder.description) {
      bodyParts.push(reminder.description);
    }
    const body = bodyParts.length > 0 ? bodyParts.join(' · ') : 'Finance reminder due';

    try {
      return await this.adapter.scheduleNotificationAsync({
        title: reminder.title,
        body,
        triggerDate: triggerTime,
        data: {
          reminderId: reminder.id,
          projectId: reminder.projectId,
          type: reminder.type,
        },
      });
    } catch {
      return null;
    }
  }

  /**
   * Cancels a previously scheduled notification.
   */
  static async cancelReminderNotification(notificationId?: string | null): Promise<boolean> {
    if (!notificationId) return false;
    try {
      return await this.adapter.cancelScheduledNotificationAsync(notificationId);
    } catch {
      return false;
    }
  }

  /**
   * Reschedules all upcoming and snoozed reminders safely (e.g. after app restart).
   * Verifies existing scheduled notification IDs to avoid duplicates.
   */
  static async rescheduleAllActiveReminders(
    reminders: FinanceReminder[],
    updateNotificationIdCallback?: (reminderId: string, notifId: string | null) => Promise<void>
  ): Promise<number> {
    try {
      const now = Date.now();
      const activeReminders = reminders.filter(
        (r) =>
          !r.isCompleted &&
          r.status !== 'completed' &&
          r.status !== 'cancelled' &&
          r.isNotificationEnabled &&
          (r.snoozedUntil ? r.snoozedUntil > now : r.reminderTime > now)
      );

      const existingIds = new Set(await this.adapter.getAllScheduledNotificationIdsAsync());
      let scheduledCount = 0;

      for (const r of activeReminders) {
        // If notification is already scheduled with a valid ID, avoid duplicating
        if (r.notificationId && existingIds.has(r.notificationId)) {
          continue;
        }

        const newId = await this.scheduleReminderNotification(r);
        if (newId) {
          scheduledCount++;
          if (updateNotificationIdCallback) {
            await updateNotificationIdCallback(r.id, newId);
          }
        }
      }

      return scheduledCount;
    } catch {
      return 0;
    }
  }
}
