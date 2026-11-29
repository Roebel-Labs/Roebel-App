-- Free animated "Röbel-Freunde" sticker pack (chat extras). Plain lootbox_rewards rows with fixed ids
-- (mirrored in apps/expo/lib/chat-plus/stickers.ts). Not added to any lootbox_reward_pool, so lootbox
-- drops are unaffected; messages/posts reference them through sticker_reward_id like owned stickers.
insert into public.lootbox_rewards (id, type, name, description, asset_url, rarity) values
  ('532d422f-1063-42aa-a9e0-936d78a344ab', 'animated_sticker', 'Moin!',          'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/moin.webp', 'common'),
  ('4abaaf06-d342-447e-bdad-aec74c3c379a', 'animated_sticker', 'Mühlenliebe',    'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/muehle.webp', 'common'),
  ('ddbe34be-b445-40c2-abea-217575b035a8', 'animated_sticker', 'Tränen gelacht', 'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/lachen.webp', 'common'),
  ('f92a662a-92d2-400e-87a3-501bd623bfb6', 'animated_sticker', 'Daumen hoch',    'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/storch.webp', 'common'),
  ('d653a040-92ae-4e16-9c88-dcfb6c4a571d', 'animated_sticker', 'Gute Nacht',     'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/gutenacht.webp', 'common'),
  ('ea8e1080-aebf-4225-b3a9-b7edd0ef5dc6', 'animated_sticker', 'Huch!',          'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/ente.webp', 'common'),
  ('cfc78322-0343-469e-95f9-c0c396628ba2', 'animated_sticker', 'Traurig',        'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/regen.webp', 'common'),
  ('fa935083-b3d2-4f87-a9c8-4b990c514256', 'animated_sticker', 'Läuft',          'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/sonne.webp', 'common'),
  ('25bfe8eb-76b3-46e2-a246-5ad801ed548f', 'animated_sticker', 'Kaffee?',        'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/kaffee.webp', 'common'),
  ('9a0c2323-30ae-4731-b45b-9f303f961369', 'animated_sticker', 'Fischbrötchen',  'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/fischbroetchen.webp', 'common'),
  ('a20537ff-dd63-4ef2-a738-508aee1323a9', 'animated_sticker', 'Danke!',         'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/danke.webp', 'common'),
  ('c9ace499-1003-4006-9080-3d273fa06633', 'animated_sticker', 'Party',          'Röbel-Freunde', 'https://www.roebel.app/chat-plus/stickers/party.webp', 'common')
on conflict (id) do nothing;
