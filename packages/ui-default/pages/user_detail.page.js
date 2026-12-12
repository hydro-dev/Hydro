import { i18n } from 'vj/utils';
import { NamedPage } from 'vj/misc/Page';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const CELL_STEP = 14; // cell size (11px) + gap (3px)

function parseDate(str) {
  const [year, month, day] = str.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function dateToKey(date) {
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${date.getUTCFullYear()}-${month}-${day}`;
}

function levelOf(count) {
  if (!count) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 10) return 3;
  return 4;
}

function escapeAttr(str) {
  return String(str).replace(/"/g, '&quot;');
}

export default new NamedPage('user_detail', () => {
  const container = document.getElementById('contributions-calendar');
  const contributions = UiContext.contributions;
  if (!container || !contributions || !contributions.days || !contributions.today) return;

  const { days } = contributions;
  const today = parseDate(contributions.today);
  // Start at the Sunday on or before (today - 364 days), end at the Saturday of today's week.
  const start = new Date(today.getTime() - 364 * MS_PER_DAY);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const end = new Date(today.getTime());
  end.setUTCDate(end.getUTCDate() + (6 - end.getUTCDay()));
  const weekCount = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY + 1) / 7;

  const months = [];
  const weeks = [];
  let lastMonth = -1;
  let lastMonthWeek = -10;
  for (let w = 0; w < weekCount; w++) {
    const cells = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start.getTime() + (w * 7 + d) * MS_PER_DAY);
      const key = dateToKey(date);
      const info = days[key] || { count: 0, accepted: 0 };
      const future = date.getTime() > today.getTime();
      const lv = levelOf(info.count);
      const tooltip = `${key}: ${info.count} ${i18n('submissions')}, ${info.accepted} ${i18n('accepted')}`;
      cells.push(`<span class="contribution-calendar__cell contribution-calendar__level-${lv}${future ? ' is-future' : ''}" data-tooltip="${escapeAttr(tooltip)}" data-tooltip-pos="top"></span>`);
      if (d === 0 && date.getUTCMonth() !== lastMonth && date.getTime() <= today.getTime()) {
        lastMonth = date.getUTCMonth();
        if (w > 0 && w - lastMonthWeek >= 3) {
          months.push({
            label: date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
            left: w * CELL_STEP,
          });
          lastMonthWeek = w;
        }
      }
    }
    weeks.push(`<span class="contribution-calendar__week">${cells.join('')}</span>`);
  }

  const monthHtml = months
    .map((m) => `<span class="contribution-calendar__month" style="left:${m.left}px">${m.label}</span>`)
    .join('');
  const weekdayHtml = ['', i18n('Mon'), '', i18n('Wed'), '', i18n('Fri'), '']
    .map((label) => `<span>${label}</span>`)
    .join('');
  const legendHtml = [0, 1, 2, 3, 4]
    .map((lv) => `<span class="contribution-calendar__cell contribution-calendar__level-${lv}"></span>`)
    .join('');

  container.innerHTML = `
    <div class="section side contribution-calendar">
      <div class="section__header">
        <h2 class="section__title">${i18n('Activity')}</h2>
      </div>
      <div class="section__body">
        <div class="contribution-calendar__summary">${i18n('activities in the last year')}</div>
        <div class="contribution-calendar__scroll">
          <div class="contribution-calendar__months">${monthHtml}</div>
          <div class="contribution-calendar__body">
            <div class="contribution-calendar__weekdays">${weekdayHtml}</div>
            <div class="contribution-calendar__weeks">${weeks.join('')}</div>
          </div>
        </div>
        <div class="contribution-calendar__legend">
          <span>${i18n('Less')}</span>${legendHtml}<span>${i18n('More')}</span>
        </div>
      </div>
    </div>
  `;
});
