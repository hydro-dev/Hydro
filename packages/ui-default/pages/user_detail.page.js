import moment from 'moment';
import { i18n } from 'vj/utils';
import { NamedPage } from 'vj/misc/Page';

const CELL_STEP = 14; // cell size (11px) + gap (3px)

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
  if (!container || !contributions || !contributions.days || !contributions.start || !contributions.today) return;

  const { days } = contributions;
  // All calendar dates are handled as UTC days to stay aligned with the keys
  // produced by the server-side aggregation.
  const start = moment.utc(contributions.start, 'YYYY-MM-DD');
  const today = moment.utc(contributions.today, 'YYYY-MM-DD');
  const end = today.clone().add(6 - today.day(), 'days');
  const weekCount = (end.diff(start, 'days') + 1) / 7;
  const monthLocale = (UserContext.viewLang || 'en-US').replace('_', '-');
  const monthFormatter = new Intl.DateTimeFormat(monthLocale, { month: 'short', timeZone: 'UTC' });

  const months = [];
  const weeks = [];
  let lastMonth = -1;
  let lastMonthWeek = -10;
  for (let w = 0; w < weekCount; w++) {
    const cells = [];
    for (let d = 0; d < 7; d++) {
      const date = start.clone().add(w * 7 + d, 'days');
      const key = date.format('YYYY-MM-DD');
      const info = days[key] || { count: 0, accepted: 0 };
      const future = date.isAfter(today);
      const lv = levelOf(info.count);
      const tooltip = `${key}: ${info.count} ${i18n('submissions')}, ${info.accepted} ${i18n('accepted')}`;
      cells.push(`<span class="contribution-calendar__cell contribution-calendar__level-${lv}${future ? ' is-future' : ''}" data-tooltip="${escapeAttr(tooltip)}" data-tooltip-pos="top center"></span>`);
      if (d === 0 && date.month() !== lastMonth && !future) {
        lastMonth = date.month();
        if (w > 0 && w - lastMonthWeek >= 3) {
          months.push({
            label: monthFormatter.format(date.toDate()),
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
