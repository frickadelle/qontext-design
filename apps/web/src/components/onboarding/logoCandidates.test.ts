import { describe, expect, test } from 'bun:test';
import { nextLogoCandidate, type LogoCandidate } from './logoCandidates';

const c = (id: string, kind: LogoCandidate['kind'], placement: LogoCandidate['placement'], svg = `<svg id="${id}"/>`): LogoCandidate => ({
  id,
  kind,
  placement,
  surface: 'light',
  svgMarkup: kind === 'svg' ? svg : undefined,
  imageUrl: kind === 'svg' ? undefined : `https://x.test/${id}.png`,
});

describe('nextLogoCandidate', () => {
  const all = [
    c('fav', 'favicon', 'meta'),
    c('foot', 'svg', 'footer'),
    c('img', 'image', 'header'),
    c('wrong', 'svg', 'header'),
    c('wrong-derived-dark', 'svg', 'header'),
    c('right', 'svg', 'header'),
  ];

  test('skips the shown logo and prefers header svg', () => {
    const shown = { surface: 'light' as const, svgMarkup: '<svg id="wrong"/>' };
    expect(nextLogoCandidate(all, new Set(['wrong']), shown)?.id).toBe('right');
  });

  test('walks header raster, footer, favicon, then gives up', () => {
    const rejected = new Set(['wrong', 'right']);
    expect(nextLogoCandidate(all, rejected)?.id).toBe('img');
    rejected.add('img');
    expect(nextLogoCandidate(all, rejected)?.id).toBe('foot');
    rejected.add('foot');
    expect(nextLogoCandidate(all, rejected)?.id).toBe('fav');
    rejected.add('fav');
    expect(nextLogoCandidate(all, rejected)).toBeNull();
  });
});
