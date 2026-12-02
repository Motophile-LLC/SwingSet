-- Ludivic Migration 016: Party Mode & Catch Phrase / Taboo Schema + 120 Seeded Cards

-- ==========================================
-- 1. ALLOW 'party' IN events.active_mode
-- ==========================================
alter table public.events
  drop constraint if exists events_active_mode_check;

alter table public.events
  add constraint events_active_mode_check
  check (active_mode in ('social', 'trivia', 'photos', 'word_games', 'party'));

-- ==========================================
-- 2. CATCH PHRASE / TABOO WORD BANK
-- ==========================================
create table if not exists public.catchphrase_words (
  id uuid primary key default gen_random_uuid(),
  deck_name text not null default 'pop_culture',
  is_lifestyle_only boolean not null default false,
  target_word text not null,
  taboo_words jsonb not null check (
    jsonb_typeof(taboo_words) = 'array'
    and jsonb_array_length(taboo_words) between 3 and 5
  ),
  created_at timestamptz not null default now()
);

create unique index if not exists idx_catchphrase_words_deck_word_unique
  on public.catchphrase_words (deck_name, lower(trim(target_word)));

create index if not exists idx_catchphrase_words_deck_lifestyle
  on public.catchphrase_words (deck_name, is_lifestyle_only);

alter table public.catchphrase_words enable row level security;

revoke all on public.catchphrase_words from anon;
grant select on public.catchphrase_words to authenticated;

drop policy if exists "Authenticated users read permitted catchphrase words" on public.catchphrase_words;
create policy "Authenticated users read permitted catchphrase words"
  on public.catchphrase_words for select
  to authenticated
  using (
    is_lifestyle_only = false
    or exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.swingset_opted_in = true
    )
  );

-- ==========================================
-- 3. CATCH PHRASE / TABOO SESSIONS
--    Note: Hidden round expiration stays strictly in Host memory
-- ==========================================
create table if not exists public.catchphrase_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'round_over', 'match_over')),
  deck_name text not null default 'mixed',
  points_to_win int not null default 7 check (points_to_win between 3 and 21),
  team_a_score int not null default 0,
  team_b_score int not null default 0,
  roster jsonb not null default '[]'::jsonb,
  active_holder_user_id uuid,
  previous_holder_user_id uuid,
  current_word_id uuid references public.catchphrase_words(id) on delete set null,
  used_word_ids jsonb not null default '[]'::jsonb,
  round_number int not null default 0,
  words_cleared_this_round int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_catchphrase_sessions_event_id
  on public.catchphrase_sessions (event_id, created_at desc);

create index if not exists idx_catchphrase_sessions_current_word_id
  on public.catchphrase_sessions (current_word_id);

alter table public.catchphrase_sessions enable row level security;

revoke all on public.catchphrase_sessions from anon;
grant select, insert, update, delete on public.catchphrase_sessions to authenticated;

drop policy if exists "Event hosts and attendees read catchphrase sessions" on public.catchphrase_sessions;
create policy "Event hosts and attendees read catchphrase sessions"
  on public.catchphrase_sessions for select
  to authenticated
  using (
    public.is_event_host(event_id)
    or public.is_active_attendee(event_id)
  );

drop policy if exists "Event hosts create catchphrase sessions" on public.catchphrase_sessions;
create policy "Event hosts create catchphrase sessions"
  on public.catchphrase_sessions for insert
  to authenticated
  with check (public.is_event_host(event_id));

drop policy if exists "Event hosts update catchphrase sessions" on public.catchphrase_sessions;
create policy "Event hosts update catchphrase sessions"
  on public.catchphrase_sessions for update
  to authenticated
  using (public.is_event_host(event_id))
  with check (public.is_event_host(event_id));

drop policy if exists "Event hosts delete catchphrase sessions" on public.catchphrase_sessions;
create policy "Event hosts delete catchphrase sessions"
  on public.catchphrase_sessions for delete
  to authenticated
  using (public.is_event_host(event_id));

-- ==========================================
-- 4. SEED 120 CURATED CARDS (6 DECKS x 20)
-- ==========================================
insert into public.catchphrase_words (deck_name, is_lifestyle_only, target_word, taboo_words)
values
  -- Pop Culture (20)
  ('pop_culture', false, 'TAYLOR SWIFT', '["Eras", "Pop", "Kelce", "Shake", "Blonde"]'::jsonb),
  ('pop_culture', false, 'NETFLIX', '["Stream", "Movies", "Chill", "Series", "Binge"]'::jsonb),
  ('pop_culture', false, 'COACHELLA', '["Festival", "Desert", "Music", "Outfits", "California"]'::jsonb),
  ('pop_culture', false, 'PODCAST', '["Audio", "Episode", "Microphone", "Listen", "Host"]'::jsonb),
  ('pop_culture', false, 'TIKTOK', '["Video", "Dance", "Scroll", "Viral", "Short"]'::jsonb),
  ('pop_culture', false, 'SUPER BOWL', '["Football", "Halftime", "Commercials", "Touchdown", "NFL"]'::jsonb),
  ('pop_culture', false, 'MARIO KART', '["Nintendo", "Racing", "Banana", "Shell", "Rainbow"]'::jsonb),
  ('pop_culture', false, 'HARLEY-DAVIDSON', '["Motorcycle", "Bike", "Engine", "Leather", "Ride"]'::jsonb),
  ('pop_culture', false, 'BEYONCE', '["Queen", "Single", "Lemonade", "Hive", "Cowboy"]'::jsonb),
  ('pop_culture', false, 'MET GALA', '["Fashion", "Red Carpet", "Vogue", "Theme", "Anna"]'::jsonb),
  ('pop_culture', false, 'SPOTIFY WRAPPED', '["Music", "Playlist", "Minutes", "Top", "December"]'::jsonb),
  ('pop_culture', false, 'MEME', '["Internet", "Funny", "Caption", "Share", "Picture"]'::jsonb),
  ('pop_culture', false, 'AUTO-TUNE', '["Sing", "Voice", "Pitch", "Robot", "Studio"]'::jsonb),
  ('pop_culture', false, 'BOLLYWOOD', '["India", "Dance", "Movies", "Hindi", "Musical"]'::jsonb),
  ('pop_culture', false, 'PAPARAZZI', '["Camera", "Celebrity", "Flash", "Photos", "Follow"]'::jsonb),
  ('pop_culture', false, 'VINYL RECORD', '["Turntable", "Needle", "Album", "Spin", "Retro"]'::jsonb),
  ('pop_culture', false, 'SNEAKERHEAD', '["Shoes", "Jordans", "Collect", "Drop", "Box"]'::jsonb),
  ('pop_culture', false, 'INFLUENCER', '["Followers", "Sponsor", "Post", "Brand", "Social"]'::jsonb),
  ('pop_culture', false, 'GRAMMYS', '["Award", "Music", "Trophy", "Song", "Winner"]'::jsonb),
  ('pop_culture', false, 'RED CARPET', '["Premiere", "Gown", "Walk", "Posing", "Stars"]'::jsonb),

  -- Food & Drink (20)
  ('food_drink', false, 'ESPRESSO', '["Coffee", "Caffeine", "Shot", "Barista", "Latte"]'::jsonb),
  ('food_drink', false, 'MARGARITA', '["Tequila", "Lime", "Salt", "Rim", "Frozen"]'::jsonb),
  ('food_drink', false, 'CHARCUTERIE', '["Cheese", "Board", "Meats", "Crackers", "Grapes"]'::jsonb),
  ('food_drink', false, 'AVOCADO TOAST', '["Bread", "Green", "Brunch", "Mash", "Egg"]'::jsonb),
  ('food_drink', false, 'SUSHI ROLL', '["Fish", "Rice", "Seaweed", "Soy", "Chopsticks"]'::jsonb),
  ('food_drink', false, 'OLD FASHIONED', '["Bourbon", "Whiskey", "Bitters", "Orange", "Cherry"]'::jsonb),
  ('food_drink', false, 'TACO TUESDAY', '["Mexican", "Shell", "Salsa", "Week", "Beef"]'::jsonb),
  ('food_drink', false, 'TIRAMISU', '["Italian", "Dessert", "Coffee", "Ladyfingers", "Cream"]'::jsonb),
  ('food_drink', false, 'SOURDOUGH', '["Bread", "Starter", "Crust", "Bake", "Tangy"]'::jsonb),
  ('food_drink', false, 'MIMOSA', '["Champagne", "Orange", "Juice", "Brunch", "Glass"]'::jsonb),
  ('food_drink', false, 'RAMEN', '["Noodles", "Broth", "Japanese", "Soup", "Egg"]'::jsonb),
  ('food_drink', false, 'BUFFALO WINGS', '["Chicken", "Spicy", "Sauce", "Ranch", "Celery"]'::jsonb),
  ('food_drink', false, 'GUACAMOLE', '["Avocado", "Dip", "Chips", "Lime", "Cilantro"]'::jsonb),
  ('food_drink', false, 'CROISSANT', '["French", "Pastry", "Butter", "Flaky", "Bakery"]'::jsonb),
  ('food_drink', false, 'COLD BREW', '["Coffee", "Iced", "Steep", "Caffeine", "Strong"]'::jsonb),
  ('food_drink', false, 'PHILLY CHEESESTEAK', '["Beef", "Roll", "Onions", "Melted", "Sandwich"]'::jsonb),
  ('food_drink', false, 'GELATO', '["Italian", "Ice Cream", "Scoop", "Sweet", "Cold"]'::jsonb),
  ('food_drink', false, 'BLOODY MARY', '["Tomato", "Vodka", "Brunch", "Spicy", "Celery"]'::jsonb),
  ('food_drink', false, 'FONDUE', '["Melted", "Cheese", "Pot", "Dip", "Bread"]'::jsonb),
  ('food_drink', false, 'MATCHA LATTE', '["Green", "Tea", "Powder", "Milk", "Japanese"]'::jsonb),

  -- Movies & TV (20)
  ('movies_tv', false, 'THE OFFICE', '["Dunder", "Michael", "Paper", "Scranton", "Jim"]'::jsonb),
  ('movies_tv', false, 'JURASSIC PARK', '["Dinosaurs", "Island", "Raptor", "Spielberg", "Amber"]'::jsonb),
  ('movies_tv', false, 'BREAKING BAD', '["Walter", "Albuquerque", "Chemistry", "Jesse", "RV"]'::jsonb),
  ('movies_tv', false, 'TITANIC', '["Ship", "Iceberg", "Jack", "Rose", "Sink"]'::jsonb),
  ('movies_tv', false, 'STRANGER THINGS', '["Upside", "Hawkins", "Eleven", "Eighties", "Monster"]'::jsonb),
  ('movies_tv', false, 'TOP GUN', '["Jet", "Maverick", "Cruise", "Pilot", "Navy"]'::jsonb),
  ('movies_tv', false, 'PLOT TWIST', '["Surprise", "Ending", "Story", "Shock", "Secret"]'::jsonb),
  ('movies_tv', false, 'CLIFFHANGER', '["Finale", "Season", "Suspense", "Wait", "Next"]'::jsonb),
  ('movies_tv', false, 'THE GODFATHER', '["Mafia", "Corleone", "Mob", "Offer", "Brando"]'::jsonb),
  ('movies_tv', false, 'FORREST GUMP', '["Run", "Chocolates", "Bench", "Hanks", "Shrimp"]'::jsonb),
  ('movies_tv', false, 'THE MATRIX', '["Neo", "Pill", "Simulation", "Keanu", "Bullet"]'::jsonb),
  ('movies_tv', false, 'FRIENDS', '["Central Perk", "Six", "Apartment", "Rachel", "Couch"]'::jsonb),
  ('movies_tv', false, 'STAR WARS', '["Jedi", "Lightsaber", "Force", "Vader", "Space"]'::jsonb),
  ('movies_tv', false, 'SHARK TANK', '["Investors", "Pitch", "Deal", "Equity", "Business"]'::jsonb),
  ('movies_tv', false, 'CAMEO', '["Surprise", "Actor", "Brief", "Guest", "Appearance"]'::jsonb),
  ('movies_tv', false, 'BOX OFFICE', '["Ticket", "Theater", "Weekend", "Sales", "Millions"]'::jsonb),
  ('movies_tv', false, 'STUNT DOUBLE', '["Dangerous", "Action", "Actor", "Fall", "Replace"]'::jsonb),
  ('movies_tv', false, 'GAME OF THRONES', '["Dragons", "Iron", "Winter", "Stark", "Kingdom"]'::jsonb),
  ('movies_tv', false, 'POST-CREDITS SCENE', '["Marvel", "Wait", "Theater", "End", "Teaser"]'::jsonb),
  ('movies_tv', false, 'SITCOM', '["Comedy", "Laugh", "Episode", "Half-Hour", "Cast"]'::jsonb),

  -- Nightlife & Social (20)
  ('nightlife_social', false, 'KARAOKE', '["Sing", "Lyrics", "Microphone", "Stage", "Screen"]'::jsonb),
  ('nightlife_social', false, 'HAPPY HOUR', '["Discount", "Drinks", "Work", "Five", "Bar"]'::jsonb),
  ('nightlife_social', false, 'SPEAKEASY', '["Hidden", "Password", "Prohibition", "Cocktail", "Secret"]'::jsonb),
  ('nightlife_social', false, 'ROOFTOP BAR', '["View", "Skyline", "Elevator", "Patio", "Drinks"]'::jsonb),
  ('nightlife_social', false, 'PUB CRAWL', '["Bars", "Walk", "Stops", "Group", "Beer"]'::jsonb),
  ('nightlife_social', false, 'BOUNCER', '["Door", "ID", "Club", "Line", "Security"]'::jsonb),
  ('nightlife_social', false, 'VIP BOOTH', '["Bottle", "Table", "Velvet", "Rope", "Reserved"]'::jsonb),
  ('nightlife_social', false, 'DISCO BALL', '["Mirror", "Spin", "Ceiling", "Dance", "Lights"]'::jsonb),
  ('nightlife_social', false, 'ICEBREAKER', '["Meet", "Strangers", "Prompt", "Talk", "Awkward"]'::jsonb),
  ('nightlife_social', false, 'LAST CALL', '["Closing", "Bartender", "Final", "Order", "Night"]'::jsonb),
  ('nightlife_social', false, 'COVER CHARGE', '["Cash", "Door", "Entry", "Fee", "Pay"]'::jsonb),
  ('nightlife_social', false, 'WINGMAN', '["Friend", "Help", "Introduce", "Backup", "Flirt"]'::jsonb),
  ('nightlife_social', false, 'DJ BOOTH', '["Mix", "Music", "Turntable", "Beat", "Request"]'::jsonb),
  ('nightlife_social', false, 'PHOTO BOOTH', '["Strip", "Props", "Pose", "Flash", "Print"]'::jsonb),
  ('nightlife_social', false, 'TRIVIA NIGHT', '["Team", "Questions", "Host", "Points", "Bar"]'::jsonb),
  ('nightlife_social', false, 'PLUS ONE', '["Guest", "Invite", "Bring", "Date", "Party"]'::jsonb),
  ('nightlife_social', false, 'CHEERS', '["Toast", "Glasses", "Clink", "Celebrate", "Drink"]'::jsonb),
  ('nightlife_social', false, 'NEON SIGN', '["Glow", "Wall", "Quote", "Bright", "Tube"]'::jsonb),
  ('nightlife_social', false, 'VALET PARKING', '["Keys", "Car", "Tip", "Front", "Ticket"]'::jsonb),
  ('nightlife_social', false, 'AFTERPARTY', '["Late", "Continue", "Next", "Club", "Morning"]'::jsonb),

  -- Everyday (20)
  ('everyday', false, 'ALARM CLOCK', '["Wake", "Morning", "Snooze", "Ring", "Bed"]'::jsonb),
  ('everyday', false, 'GROUP CHAT', '["Text", "Messages", "Phone", "Mute", "Friends"]'::jsonb),
  ('everyday', false, 'SELF-CHECKOUT', '["Grocery", "Scan", "Bag", "Machine", "Beep"]'::jsonb),
  ('everyday', false, 'PARALLEL PARKING', '["Car", "Curb", "Reverse", "Space", "Street"]'::jsonb),
  ('everyday', false, 'SNOOZE BUTTON', '["Nine", "Sleep", "Alarm", "Bed", "Morning"]'::jsonb),
  ('everyday', false, 'PASSPORT', '["Travel", "Airport", "Stamp", "Country", "Book"]'::jsonb),
  ('everyday', false, 'UMBRELLA', '["Rain", "Wet", "Open", "Handle", "Storm"]'::jsonb),
  ('everyday', false, 'WIFI PASSWORD', '["Internet", "Router", "Connect", "Letters", "Network"]'::jsonb),
  ('everyday', false, 'ASTRONAUT', '["Space", "Moon", "NASA", "Suit", "Rocket"]'::jsonb),
  ('everyday', false, 'ELEVATOR PITCH', '["Short", "Seconds", "Sell", "Idea", "Summary"]'::jsonb),
  ('everyday', false, 'CARPOOL LANE', '["Highway", "Two", "Traffic", "Fast", "Diamond"]'::jsonb),
  ('everyday', false, 'JIGSAW PUZZLE', '["Pieces", "Box", "Edge", "Corner", "Fit"]'::jsonb),
  ('everyday', false, 'NOISE CANCELLING', '["Headphones", "Quiet", "Flight", "Block", "Sound"]'::jsonb),
  ('everyday', false, 'ROAD TRIP', '["Drive", "Snacks", "Playlist", "Highway", "Map"]'::jsonb),
  ('everyday', false, 'BOARDING PASS', '["Flight", "Gate", "Seat", "Airport", "Scan"]'::jsonb),
  ('everyday', false, 'THERMOSTAT', '["Heat", "Cool", "Degrees", "Wall", "Air"]'::jsonb),
  ('everyday', false, 'TOOTHBRUSH', '["Paste", "Mouth", "Clean", "Morning", "Bristles"]'::jsonb),
  ('everyday', false, 'LAUNDRY DAY', '["Wash", "Fold", "Dryer", "Soap", "Basket"]'::jsonb),
  ('everyday', false, 'WINDOW SEAT', '["Airplane", "View", "Clouds", "Aisle", "Lean"]'::jsonb),
  ('everyday', false, 'BATTERY SAVER', '["Phone", "Percent", "Low", "Charge", "Power"]'::jsonb),

  -- After Dark (20, SwingSet Lifestyle-only — playful & tasteful, never explicit)
  ('after_dark', true, 'BLINDFOLD', '["Eyes", "Sight", "Silk", "Cover", "Dark"]'::jsonb),
  ('after_dark', true, 'TRUTH OR DARE', '["Game", "Question", "Challenge", "Spin", "Choice"]'::jsonb),
  ('after_dark', true, 'MASQUERADE', '["Mask", "Ball", "Mystery", "Costume", "Eyes"]'::jsonb),
  ('after_dark', true, 'HOTEL KEYCARD', '["Room", "Door", "Swipe", "Lobby", "Check-In"]'::jsonb),
  ('after_dark', true, 'PRIVATE POOL', '["Swim", "Backyard", "Water", "Night", "Cabana"]'::jsonb),
  ('after_dark', true, 'LATE CHECKOUT', '["Hotel", "Noon", "Morning", "Sleep", "Front Desk"]'::jsonb),
  ('after_dark', true, 'SECRET CRUSH', '["Like", "Hide", "Flirt", "Blush", "Admirer"]'::jsonb),
  ('after_dark', true, 'CHAMPAGNE ROOM', '["Bubbly", "VIP", "Curtain", "Lounge", "Glass"]'::jsonb),
  ('after_dark', true, 'SPEED DATING', '["Bell", "Timer", "Minutes", "Table", "Switch"]'::jsonb),
  ('after_dark', true, 'MOOD LIGHTING', '["Dim", "Candles", "Glow", "Lamp", "Vibe"]'::jsonb),
  ('after_dark', true, 'SKINNY DIPPING', '["Swim", "Pool", "Clothes", "Midnight", "Water"]'::jsonb),
  ('after_dark', true, 'HOT TUB', '["Bubbles", "Warm", "Jets", "Soak", "Steam"]'::jsonb),
  ('after_dark', true, 'SILK ROBE', '["Belt", "Smooth", "Lounge", "Morning", "Wear"]'::jsonb),
  ('after_dark', true, 'DRESS CODE', '["Outfit", "Rules", "Club", "Wear", "Attire"]'::jsonb),
  ('after_dark', true, 'CODE WORD', '["Secret", "Signal", "Safe", "Pause", "Phrase"]'::jsonb),
  ('after_dark', true, 'PENTHOUSE SUITE', '["Top", "Floor", "Elevator", "Luxury", "View"]'::jsonb),
  ('after_dark', true, 'BODY PAINT', '["Brush", "Color", "Art", "Skin", "Glow"]'::jsonb),
  ('after_dark', true, 'SPIN THE BOTTLE', '["Circle", "Point", "Floor", "Glass", "Turn"]'::jsonb),
  ('after_dark', true, 'DO NOT DISTURB', '["Sign", "Handle", "Hotel", "Door", "Knock"]'::jsonb),
  ('after_dark', true, 'SLOW DANCE', '["Music", "Close", "Hold", "Song", "Floor"]'::jsonb)
on conflict (deck_name, lower(trim(target_word))) do nothing;
