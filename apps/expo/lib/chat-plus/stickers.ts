// The free animated "Röbel-Freunde" sticker pack. Each sticker is a lootbox_rewards row (fixed id,
// not in any lootbox pool), so sending works through the existing sticker_reward_id path.
import type { LootboxReward } from '@/lib/supabase-rewards';
import { CHAT_PLUS_ORIGIN } from './catalog';

const PACK: [id: string, slug: string, name: string][] = [
  ['532d422f-1063-42aa-a9e0-936d78a344ab', 'moin', 'Moin!'],
  ['4abaaf06-d342-447e-bdad-aec74c3c379a', 'muehle', 'Mühlenliebe'],
  ['ddbe34be-b445-40c2-abea-217575b035a8', 'lachen', 'Tränen gelacht'],
  ['f92a662a-92d2-400e-87a3-501bd623bfb6', 'storch', 'Daumen hoch'],
  ['d653a040-92ae-4e16-9c88-dcfb6c4a571d', 'gutenacht', 'Gute Nacht'],
  ['ea8e1080-aebf-4225-b3a9-b7edd0ef5dc6', 'ente', 'Huch!'],
  ['cfc78322-0343-469e-95f9-c0c396628ba2', 'regen', 'Traurig'],
  ['fa935083-b3d2-4f87-a9c8-4b990c514256', 'sonne', 'Läuft'],
  ['25bfe8eb-76b3-46e2-a246-5ad801ed548f', 'kaffee', 'Kaffee?'],
  ['9a0c2323-30ae-4731-b45b-9f303f961369', 'fischbroetchen', 'Fischbrötchen'],
  ['a20537ff-dd63-4ef2-a738-508aee1323a9', 'danke', 'Danke!'],
  ['c9ace499-1003-4006-9080-3d273fa06633', 'party', 'Party'],
];

export const FREE_STICKERS: LootboxReward[] = PACK.map(([id, slug, name]) => ({
  id,
  type: 'animated_sticker',
  name,
  description: 'Röbel-Freunde',
  asset_url: `${CHAT_PLUS_ORIGIN}/stickers/${slug}.webp`,
  rarity: 'common',
  coin_value: null,
  created_at: '2026-11-29T00:00:00Z',
}));
