import { isLeader } from "../leaderElection";
import cron from "../leaderCron";
import { storage } from "../storage";
import { selectUpcomingWorldDays, worldDayOccurrence } from "../services/worldDayOccurrences";
import type { WorldDay } from "@shared/schema";
import {
  addDays,
  formatGregorianAr,
  riyadhStartOfDay,
  riyadhYmd,
  toYmd,
  type Ymd,
} from "@shared/occasionDates";

const LOG_PREFIX = "[WorldDaysReminder]";

const REMINDER_OFFSETS: Record<string, number> = {
  week_before: 7,
  day_before: 1,
  same_day: 0,
};

/** 00:01 بتوقيت الرياض في يوم التذكير (قبل الموعد بـ offset أيام). */
function calculateReminderDate(occurrence: Ymd, reminderType: string): Date {
  const reminderDay = addDays(occurrence, -(REMINDER_OFFSETS[reminderType] ?? 0));
  return new Date(riyadhStartOfDay(reminderDay).getTime() + 60 * 1000);
}

/** نفس يوم الرياض (تذكيرات قديمة جُدولت 00:01 UTC أي 03:01 الرياض، فلا تتكرر). */
function sameRiyadhDay(a: Date, b: Date): boolean {
  const x = toYmd(a);
  const y = toYmd(b);
  return !!x && !!y && x.year === y.year && x.month === y.month && x.day === y.day;
}

/**
 * المناسبات الهجرية: event_date/month/day نسخة من الموعد القادم الميلادي (للشاشات العامة
 * القديمة التي تقرأ هذه الأعمدة). بعد مرور الموعد تُحدَّث إلى موعد السنة الهجرية التالية.
 */
async function refreshHijriAnchors(allDays: WorldDay[]) {
  for (const day of allDays) {
    if (day.recurrenceCalendar !== "hijri") continue;
    const occ = worldDayOccurrence(day);
    if (!occ.next || !occ.nextIso || occ.nextIso === String(day.eventDate).slice(0, 10)) continue;
    await storage.updateWorldDay(day.id, { eventDate: occ.nextIso, month: occ.next.month, day: occ.next.day });
    console.log(`${LOG_PREFIX} Moved hijri occasion ${day.nameAr} to ${occ.nextIso}`);
  }
}

async function createRemindersForUpcomingDays() {
  try {
    console.log(`${LOG_PREFIX} Checking for upcoming world days...`);

    const allDays = await storage.getAllWorldDays({ isActive: true });
    try {
      await refreshHijriAnchors(allDays);
    } catch (error) {
      console.error(`${LOG_PREFIX} Error refreshing hijri dates:`, error);
    }
    const upcomingDays = selectUpcomingWorldDays(allDays, 30);
    const todayStart = riyadhStartOfDay(riyadhYmd());

    for (const worldDay of upcomingDays) {
      // الموعد القادم (هذه السنة أو القادمة)، لا التاريخ المخزَّن في event_date.
      // كان الكود يستخدم event_date، فلا تُنشأ تذكيرات لمناسبة سنوية مخزّنة بسنة
      // ماضية، ولا تتكرر التذكيرات في السنة التالية (التحقق كان بالنوع فقط).
      const occurrence = toYmd(worldDay.nextOccurrence);
      if (!occurrence) continue;

      const existingReminders = await storage.getWorldDayReminders(worldDay.id);

      for (const reminderType of Object.keys(REMINDER_OFFSETS)) {
        const scheduledFor = calculateReminderDate(occurrence, reminderType);
        if (scheduledFor < todayStart) continue;
        const exists = existingReminders.some(
          (r) => r.reminderType === reminderType && sameRiyadhDay(new Date(r.scheduledFor), scheduledFor),
        );
        if (exists) continue;
        await storage.createWorldDayReminder({
          worldDayId: worldDay.id,
          reminderType,
          scheduledFor,
          status: "pending",
        });
        console.log(`${LOG_PREFIX} Created ${reminderType} reminder for ${worldDay.nameAr} (scheduled: ${scheduledFor.toISOString()})`);
      }
    }
  } catch (error) {
    console.error(`${LOG_PREFIX} Error creating reminders:`, error);
  }
}

async function processPendingReminders() {
  try {
    console.log(`${LOG_PREFIX} Processing pending reminders...`);
    
    const pendingReminders = await storage.getPendingReminders();
    console.log(`${LOG_PREFIX} Found ${pendingReminders.length} pending reminders`);
    
    for (const reminder of pendingReminders) {
      try {
        const worldDay = await storage.getWorldDayById(reminder.worldDayId);
        if (!worldDay) {
          console.warn(`${LOG_PREFIX} World day not found for reminder ${reminder.id}`);
          await storage.updateWorldDayReminderStatus(reminder.id, "failed", undefined, "World day not found");
          continue;
        }
        
        // تاريخ الموعد الذي يخصه التذكير (يوم التذكير + الإزاحة)، بأرقام لاتينية.
        const reminderDay = toYmd(new Date(reminder.scheduledFor));
        const occurrence = reminderDay
          ? addDays(reminderDay, REMINDER_OFFSETS[reminder.reminderType] ?? 0)
          : toYmd(worldDay.eventDate);
        const eventDateFormatted = occurrence ? formatGregorianAr(occurrence, { weekday: true }) : "";
        
        let notificationTitle = "";
        let notificationMessage = "";
        
        switch (reminder.reminderType) {
          case "week_before":
            notificationTitle = "تذكير: يوم عالمي قادم";
            notificationMessage = `${worldDay.nameAr} بعد أسبوع (${eventDateFormatted})`;
            break;
          case "day_before":
            notificationTitle = "تذكير: يوم عالمي غداً";
            notificationMessage = `${worldDay.nameAr} غداً (${eventDateFormatted})`;
            break;
          case "same_day":
            notificationTitle = "اليوم هو يوم عالمي";
            notificationMessage = `اليوم هو ${worldDay.nameAr}`;
            break;
        }
        
        console.log(`${LOG_PREFIX} Reminder: ${notificationTitle} - ${notificationMessage}`);
        
        await storage.updateWorldDayReminderStatus(reminder.id, "sent", new Date());
        
        console.log(`${LOG_PREFIX} ✅ Processed reminder for ${worldDay.nameAr}`);
      } catch (error) {
        console.error(`${LOG_PREFIX} Error processing reminder ${reminder.id}:`, error);
        await storage.updateWorldDayReminderStatus(
          reminder.id, 
          "failed", 
          undefined, 
          error instanceof Error ? error.message : "Unknown error"
        );
      }
    }
  } catch (error) {
    console.error(`${LOG_PREFIX} Error processing reminders:`, error);
  }
}

export async function runWorldDaysReminderJob() {
  console.log(`${LOG_PREFIX} 🔄 Running world days reminder job...`);
  await createRemindersForUpcomingDays();
  await processPendingReminders();
  console.log(`${LOG_PREFIX} ✅ Job completed`);
}

export function startWorldDaysReminderJob() {
  console.log(`${LOG_PREFIX} 🚀 Starting world days reminder scheduler...`);
  
  cron.schedule("0 5 * * *", async () => {
    await runWorldDaysReminderJob();
  }, {
    timezone: "Asia/Riyadh"
  });
  
  console.log(`${LOG_PREFIX} ✅ Scheduler started (runs daily at 08:00 Saudi time / 05:00 UTC)`);
  
  setTimeout(async () => {
    if (!isLeader()) return;
    console.log(`${LOG_PREFIX} 🔄 Running initial check on startup...`);
    await runWorldDaysReminderJob();
  }, 5000);
}
