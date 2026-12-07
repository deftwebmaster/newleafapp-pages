import { config, shareURL } from '../config.js';
import { today } from '../core/dates.js';

// Daily reminders as a calendar file. The calendar app delivers the alerts, so Newleaf needs no server
// or notification permission, and nothing personal goes into the file.
export const reminderKinds = Object.freeze({
  morning: { label: 'Morning reflection', time: '07:30', route: '/practice/morning',
    summary: `${config.name}: Morning reflection`, description: 'Take a few quiet minutes to begin the day.' },
  evening: { label: 'Evening reflection', time: '21:00', route: '/practice/evening',
    summary: `${config.name}: Evening reflection`, description: 'Look back on the day and write a few honest lines.' },
});

const validTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const text = value => String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const utcStamp = date => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// Lines longer than 75 octets must be folded. Fold by characters with a safe margin.
function fold(line) {
  const parts = [];
  for (let index = 0; index < line.length; index += 60) parts.push(line.slice(index, index + 60));
  return parts.join('\r\n ');
}

export function reminderFields() {
  return Object.entries(reminderKinds).map(([id, kind]) => `<div class="reminder-choice">
    <label class="check-field"><input type="checkbox" name="kind" value="${id}" checked> ${kind.label}</label>
    <label class="field"><span>${kind.label} time</span><input type="time" name="${id}-time" value="${kind.time}" required></label>
  </div>`).join('');
}

export function reminderCalendar(choices, { now = new Date(), url = shareURL, uid = () => crypto.randomUUID() } = {}) {
  if (!choices.length) throw new Error('Choose at least one reminder.');
  const start = today(now).replaceAll('-', '');
  const events = choices.map(({ kind, time }) => {
    const reminder = reminderKinds[kind];
    if (!reminder || !validTime(time)) throw new Error('Choose a time for each reminder.');
    const link = url(reminder.route);
    return [
      'BEGIN:VEVENT',
      `UID:${uid()}@${new URL(config.deployment).host}`,
      `DTSTAMP:${utcStamp(now)}`,
      // A floating local time keeps the reminder at the same clock time when you travel.
      `DTSTART:${start}T${time.replace(':', '')}00`,
      'DURATION:PT10M',
      'RRULE:FREQ=DAILY',
      `SUMMARY:${text(reminder.summary)}`,
      `DESCRIPTION:${text(`${reminder.description} ${link}`)}`,
      `URL:${link}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:${text(reminder.summary)}`, 'END:VALARM',
      'END:VEVENT',
    ];
  });
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${config.organization}//${config.name} Reminders//EN`,
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events.flat(), 'END:VCALENDAR'];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

const weekdayCodes = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

// A weekly meeting as a repeating calendar event, starting on the next matching day.
export function meetingCalendar({ name, weekday, time }, { now = new Date(), url = shareURL, uid = () => crypto.randomUUID() } = {}) {
  const title = String(name ?? '').trim();
  if (!title || title.length > 80) throw new Error('Enter the meeting name.');
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw new Error('Choose a day.');
  if (!validTime(time)) throw new Error('Choose a time.');
  const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (weekday - now.getDay() + 7) % 7);
  const link = url('/meetings');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${config.organization}//${config.name} Reminders//EN`,
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${uid()}@${new URL(config.deployment).host}`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${today(first).replaceAll('-', '')}T${time.replace(':', '')}00`,
    'DURATION:PT1H',
    `RRULE:FREQ=WEEKLY;BYDAY=${weekdayCodes[weekday]}`,
    `SUMMARY:${text(title)}`,
    `DESCRIPTION:${text(`Meeting reminder from ${config.name}. Log it afterward: ${link}`)}`,
    `URL:${link}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT30M', `DESCRIPTION:${text(title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

const nextDay = value => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
};

// Upcoming sobriety milestones as all-day events with a morning alert. Titles stay discreet
// ("Newleaf: 1 year"), because calendars often show on lock screens and sync to other devices.
export function milestoneCalendar(marks, { now = new Date(), url = shareURL, uid = () => crypto.randomUUID() } = {}) {
  const upcoming = marks.filter(mark => mark.date > today(now));
  if (!upcoming.length) throw new Error('There are no upcoming milestones to add.');
  const link = url('/sobriety');
  const events = upcoming.map(mark => [
    'BEGIN:VEVENT',
    `UID:${uid()}@${new URL(config.deployment).host}`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART;VALUE=DATE:${mark.date.replaceAll('-', '')}`,
    `DTEND;VALUE=DATE:${nextDay(mark.date).replaceAll('-', '')}`,
    `SUMMARY:${text(`${config.name}: ${mark.label}`)}`,
    `DESCRIPTION:${text(`A milestone worth marking. Take a moment to honor it. ${link}`)}`,
    `URL:${link}`,
    'TRANSP:TRANSPARENT',
    // 9 a.m. on the day.
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT9H', `DESCRIPTION:${text(`${config.name}: ${mark.label}`)}`, 'END:VALARM',
    'END:VEVENT',
  ]);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${config.organization}//${config.name} Reminders//EN`,
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...events.flat(), 'END:VCALENDAR'];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
