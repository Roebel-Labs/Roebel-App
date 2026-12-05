import { partitionExploreEvents, rankHighlights, selectHeroEvents } from '../explore-events';
import type { EventRecord } from '../types';

// Wednesday 2026-09-16 (ISO week Mon 14 → Sun 20).
const NOW = new Date(2026, 8, 16, 12, 0, 0);

function ev(partial: Partial<EventRecord> & { id: string; date: string }): EventRecord {
  return {
    title: partial.id,
    description: null,
    time: null,
    end_time: null,
    location: 'Marktplatz 1, 17207 Röbel/Müritz',
    organizer_name: 'Test',
    organizer_email: '',
    organizer_phone: null,
    category: null,
    status: 'approved',
    image_url: null,
    audio_url: null,
    website_url: null,
    ticket_price: null,
    max_attendees: null,
    created_at: '',
    updated_at: '',
    is_popular: null,
    is_cancelled: null,
    is_recurring: null,
    latitude: null,
    longitude: null,
    place_id: null,
    formatted_address: null,
    address_components: null,
    ...partial,
  } as EventRecord;
}

const ids = (list: EventRecord[]) => list.map((e) => e.id);

describe('partitionExploreEvents', () => {
  it('puts a Röbel event later this week into thisWeek only', () => {
    const { thisWeek, later, nearby } = partitionExploreEvents(
      [ev({ id: 'a', date: '2026-09-19' })],
      NOW
    );
    expect(ids(thisWeek)).toEqual(['a']);
    expect(ids(later)).toEqual([]);
    expect(ids(nearby)).toEqual([]);
  });

  it('puts a Röbel event next week into later only', () => {
    const { thisWeek, later, nearby } = partitionExploreEvents(
      [ev({ id: 'b', date: '2026-09-23' })],
      NOW
    );
    expect(ids(thisWeek)).toEqual([]);
    expect(ids(later)).toEqual(['b']);
    expect(ids(nearby)).toEqual([]);
  });

  it('lists an out-of-town event under nearby only, whatever the week', () => {
    const { thisWeek, later, nearby } = partitionExploreEvents(
      [
        ev({ id: 'waren-thisweek', date: '2026-09-18', location: 'Waren' }),
        ev({ id: 'waren-later', date: '2026-10-02', location: 'Waren' }),
      ],
      NOW
    );
    expect(ids(thisWeek)).toEqual([]);
    expect(ids(nearby)).toEqual(['waren-thisweek', 'waren-later']);
    expect(ids(later)).toEqual([]);
  });

  it('treats a neighbouring village with the 17207 postcode as nearby (Google locality wins)', () => {
    const { later, nearby } = partitionExploreEvents(
      [
        ev({
          id: 'bollewick',
          date: '2026-10-02',
          location: 'DIE SCHEUNE Bollewick, Dudel 1, 17207 Röbel/Bollewick',
          formatted_address: 'Röbel/Müritz DE, Dudel 1, 17207 Bollewick, Germany',
          address_components: [
            { long_name: 'Bollewick', short_name: 'Bollewick', types: ['locality', 'political'] },
            { long_name: '17207', short_name: '17207', types: ['postal_code'] },
          ],
        }),
        ev({
          id: 'roebel',
          date: '2026-10-02',
          address_components: [
            { long_name: 'Röbel/Müritz', short_name: 'Röbel/Müritz', types: ['locality', 'political'] },
          ],
        }),
      ],
      NOW
    );
    expect(ids(nearby)).toEqual(['bollewick']);
    expect(ids(later)).toEqual(['roebel']);
  });

  it('keeps popular events out of nearby and later but inside thisWeek', () => {
    const { thisWeek, later, nearby } = partitionExploreEvents(
      [
        ev({ id: 'pop-roebel', date: '2026-09-17', is_popular: true }),
        ev({ id: 'pop-waren', date: '2026-10-05', is_popular: true, location: 'Waren' }),
      ],
      NOW
    );
    expect(ids(thisWeek)).toEqual(['pop-roebel']);
    expect(ids(later)).toEqual([]);
    expect(ids(nearby)).toEqual([]);
  });

  it('drops past events from every bucket (restored cache from a previous day)', () => {
    const { thisWeek, later, nearby } = partitionExploreEvents(
      [
        ev({ id: 'yesterday', date: '2026-09-15' }),
        ev({ id: 'yesterday-waren', date: '2026-09-15', location: 'Waren' }),
      ],
      NOW
    );
    expect(ids(thisWeek)).toEqual([]);
    expect(ids(later)).toEqual([]);
    expect(ids(nearby)).toEqual([]);
  });

  it('counts today as a future event', () => {
    const { thisWeek } = partitionExploreEvents([ev({ id: 'today', date: '2026-09-16' })], NOW);
    expect(ids(thisWeek)).toEqual(['today']);
  });

  it('preserves input order inside each bucket', () => {
    const { later } = partitionExploreEvents(
      [ev({ id: 'x', date: '2026-09-30' }), ev({ id: 'y', date: '2026-09-25' })],
      NOW
    );
    expect(ids(later)).toEqual(['x', 'y']);
  });
});

describe('selectHeroEvents', () => {
  it('drops past popular events and keeps order', () => {
    const hero = selectHeroEvents(
      [
        ev({ id: 'old', date: '2026-09-01', is_popular: true }),
        ev({ id: 'soon', date: '2026-09-16', is_popular: true }),
        ev({ id: 'next', date: '2026-09-30', is_popular: true }),
      ],
      NOW
    );
    expect(ids(hero)).toEqual(['soon', 'next']);
  });

  it('returns the same array instance when nothing is filtered out', () => {
    const input = [ev({ id: 'soon', date: '2026-09-16', is_popular: true })];
    expect(selectHeroEvents(input, NOW)).toBe(input);
  });
});

describe('place-aware local events (Ortis)', () => {
  it('treats an event of another Gemeinde as local, not "In der Nähe"', () => {
    const e = ev({ id: 'b', date: '2026-09-18', location: 'Büchen, Bürgerplatz', place_ags: '01053020' });
    const b = partitionExploreEvents([e], NOW);
    expect(b.thisWeek.map((x) => x.id)).toEqual(['b']);
    expect(b.nearby).toEqual([]);
  });
});

describe('rankHighlights', () => {
  const a = ev({ id: 'a', date: '2026-09-20', image_url: 'https://x/a.jpg' });
  const b = ev({ id: 'b', date: '2026-09-21', image_url: 'https://x/b.jpg' });
  const c = ev({ id: 'c', date: '2026-09-22', image_url: 'https://x/c.jpg' });
  const past = ev({ id: 'p', date: '2026-09-01', image_url: 'https://x/p.jpg' });

  it('ranks by interest count and drops past events', () => {
    const r = rankHighlights([a, b, c, past], { c: 5, a: 2 }, 0.42, 5, NOW);
    expect(r.map((x) => x.id).slice(0, 2)).toEqual(['c', 'a']);
    expect(r.map((x) => x.id)).not.toContain('p');
  });

  it('keeps editor-picked popular events first', () => {
    const pop = ev({ id: 'pop', date: '2026-09-25', image_url: 'https://x/pop.jpg', is_popular: true });
    expect(rankHighlights([a, pop], { a: 50 }, 0.1, 5, NOW)[0].id).toBe('pop');
  });

  it('orders ties randomly per seed but stable for one seed', () => {
    const one = rankHighlights([a, b, c], {}, 0.11, 3, NOW).map((x) => x.id);
    expect(rankHighlights([a, b, c], {}, 0.11, 3, NOW).map((x) => x.id)).toEqual(one);
    const orders = new Set([0.11, 0.37, 0.58, 0.73, 0.91].map((s) => rankHighlights([a, b, c], {}, s, 3, NOW).map((x) => x.id).join()));
    expect(orders.size).toBeGreaterThan(1);
  });

  it('prefers events with an image and dedupes', () => {
    const noImg = ev({ id: 'n', date: '2026-09-19' });
    const r = rankHighlights([noImg, a, a], { n: 99 }, 0.5, 2, NOW);
    expect(r.map((x) => x.id)).toEqual(['a', 'n']);
  });
});
