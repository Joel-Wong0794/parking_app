import { describe, expect, it } from 'vitest';
import { parseRatePage } from './onemotoring.js';

const PAGE = `
<html><body>
<table class="parking_rate">
  <thead><tr><th>Car Park</th><th>Weekdays<br> before 5/6pm</th><th>Weekdays<br> after 5/6pm</th>
  <th>Saturdays</th><th>Sundays/Public Holidays</th></tr></thead>
  <tbody>
    <tr>
      <td data-label="Car Park">Suntec City</td>
      <td data-label="Weekdays before 5/6pm">7.00am-5.00pm: $2.60 for 1st hr;<br> $1.30 per 30 min</td>
      <td data-label="Weekdays After 5/6pm">5.00pm-4.00am: $3.00 per entry</td>
      <td data-label="Saturdays">Same as weekdays</td>
      <td data-label="Sundays/Public Holidays">Same as Saturday</td>
    </tr>
    <tr><td colspan="5">Note: rates may change</td></tr>
    <tr>
      <td>Marks &amp; Spencer</td><td>$1.00 per hr</td><td>-</td><td>-</td><td>-</td>
    </tr>
  </tbody>
</table>
<table class="other"><tr><td>a</td><td>b</td><td>c</td><td>d</td><td>e</td></tr></table>
</body></html>`;

describe('parseRatePage', () => {
  it('reads each five-cell row of the rate tables as plain text, with the page it came from', () => {
    const rows = parseRatePage(PAGE, 'https://example.test/rates.1.html');
    expect(rows).toEqual([
      {
        name: 'Suntec City',
        pageUrl: 'https://example.test/rates.1.html',
        weekday: '7.00am-5.00pm: $2.60 for 1st hr; $1.30 per 30 min',
        weekdayEvening: '5.00pm-4.00am: $3.00 per entry',
        saturday: 'Same as weekdays',
        sunday: 'Same as Saturday',
      },
      expect.objectContaining({ name: 'Marks & Spencer', weekday: '$1.00 per hr' }),
    ]);
  });

  it('returns nothing for a page without rate tables', () => {
    expect(parseRatePage('<html><body>Not found</body></html>', 'x')).toEqual([]);
  });
});
