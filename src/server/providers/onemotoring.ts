import type { MallRates } from '../../shared/domain/mall-rates.js';

/** OneMotoring's parking-rate pages, numbered from 1. Past the last page the site serves page 1 again. */
export const ratePageUrl = (page: number) =>
  `https://onemotoring.lta.gov.sg/content/onemotoring/home/owning/ongoing-car-costs/parking/parking_rates.${page}.html`;

const toText = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Reads the rate tables of one OneMotoring page. Each row has five cells: carpark, weekdays before
 * 5/6pm, weekdays after 5/6pm, Saturdays, Sundays and public holidays. Rows of another shape are skipped.
 */
export function parseRatePage(html: string, pageUrl: string): MallRates[] {
  const rows: MallRates[] = [];
  for (const table of html.match(/<table class="parking_rate">[\s\S]*?<\/table>/g) ?? []) {
    for (const [, row = ''] of table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(([, cell = '']) => toText(cell));
      const [name, weekday, weekdayEvening, saturday, sunday] = cells;
      if (cells.length !== 5 || !name) continue;
      rows.push({
        name,
        pageUrl,
        weekday: weekday!,
        weekdayEvening: weekdayEvening!,
        saturday: saturday!,
        sunday: sunday!,
      });
    }
  }
  return rows;
}
