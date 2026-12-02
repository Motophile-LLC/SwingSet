import { CatchPhraseCard, CatchPhraseDeckId } from '../types/swingset';

export interface CatchPhraseDeckDefinition {
  id: CatchPhraseDeckId;
  label: string;
  tag: string;
  isLifestyleOnly: boolean;
}

export const CATCHPHRASE_DECKS: CatchPhraseDeckDefinition[] = [
  { id: 'mixed', label: 'Party Mix', tag: 'ALL', isLifestyleOnly: false },
  { id: 'pop_culture', label: 'Pop Culture', tag: 'POP', isLifestyleOnly: false },
  { id: 'food_drink', label: 'Food & Drink', tag: 'BAR', isLifestyleOnly: false },
  { id: 'movies_tv', label: 'Movies & TV', tag: 'FILM', isLifestyleOnly: false },
  { id: 'nightlife_social', label: 'Nightlife', tag: 'CLUB', isLifestyleOnly: false },
  { id: 'everyday', label: 'Everyday', tag: 'LIFE', isLifestyleOnly: false },
  { id: 'after_dark', label: 'After Dark', tag: 'VIP', isLifestyleOnly: true },
];

export const CATCHPHRASE_CARDS: CatchPhraseCard[] = [
  // Pop Culture (20)
  { id: 'cp-pop-01', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'TAYLOR SWIFT', tabooWords: ['Eras', 'Pop', 'Kelce', 'Shake', 'Blonde'] },
  { id: 'cp-pop-02', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'NETFLIX', tabooWords: ['Stream', 'Movies', 'Chill', 'Series', 'Binge'] },
  { id: 'cp-pop-03', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'COACHELLA', tabooWords: ['Festival', 'Desert', 'Music', 'Outfits', 'California'] },
  { id: 'cp-pop-04', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'PODCAST', tabooWords: ['Audio', 'Episode', 'Microphone', 'Listen', 'Host'] },
  { id: 'cp-pop-05', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'TIKTOK', tabooWords: ['Video', 'Dance', 'Scroll', 'Viral', 'Short'] },
  { id: 'cp-pop-06', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'SUPER BOWL', tabooWords: ['Football', 'Halftime', 'Commercials', 'Touchdown', 'NFL'] },
  { id: 'cp-pop-07', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'MARIO KART', tabooWords: ['Nintendo', 'Racing', 'Banana', 'Shell', 'Rainbow'] },
  { id: 'cp-pop-08', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'HARLEY-DAVIDSON', tabooWords: ['Motorcycle', 'Bike', 'Engine', 'Leather', 'Ride'] },
  { id: 'cp-pop-09', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'BEYONCE', tabooWords: ['Queen', 'Single', 'Lemonade', 'Hive', 'Cowboy'] },
  { id: 'cp-pop-10', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'MET GALA', tabooWords: ['Fashion', 'Red Carpet', 'Vogue', 'Theme', 'Anna'] },
  { id: 'cp-pop-11', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'SPOTIFY WRAPPED', tabooWords: ['Music', 'Playlist', 'Minutes', 'Top', 'December'] },
  { id: 'cp-pop-12', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'MEME', tabooWords: ['Internet', 'Funny', 'Caption', 'Share', 'Picture'] },
  { id: 'cp-pop-13', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'AUTO-TUNE', tabooWords: ['Sing', 'Voice', 'Pitch', 'Robot', 'Studio'] },
  { id: 'cp-pop-14', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'BOLLYWOOD', tabooWords: ['India', 'Dance', 'Movies', 'Hindi', 'Musical'] },
  { id: 'cp-pop-15', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'PAPARAZZI', tabooWords: ['Camera', 'Celebrity', 'Flash', 'Photos', 'Follow'] },
  { id: 'cp-pop-16', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'VINYL RECORD', tabooWords: ['Turntable', 'Needle', 'Album', 'Spin', 'Retro'] },
  { id: 'cp-pop-17', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'SNEAKERHEAD', tabooWords: ['Shoes', 'Jordans', 'Collect', 'Drop', 'Box'] },
  { id: 'cp-pop-18', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'INFLUENCER', tabooWords: ['Followers', 'Sponsor', 'Post', 'Brand', 'Social'] },
  { id: 'cp-pop-19', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'GRAMMYS', tabooWords: ['Award', 'Music', 'Trophy', 'Song', 'Winner'] },
  { id: 'cp-pop-20', deckName: 'pop_culture', isLifestyleOnly: false, targetWord: 'RED CARPET', tabooWords: ['Premiere', 'Gown', 'Walk', 'Posing', 'Stars'] },

  // Food & Drink (20)
  { id: 'cp-food-01', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'ESPRESSO', tabooWords: ['Coffee', 'Caffeine', 'Shot', 'Barista', 'Latte'] },
  { id: 'cp-food-02', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'MARGARITA', tabooWords: ['Tequila', 'Lime', 'Salt', 'Rim', 'Frozen'] },
  { id: 'cp-food-03', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'CHARCUTERIE', tabooWords: ['Cheese', 'Board', 'Meats', 'Crackers', 'Grapes'] },
  { id: 'cp-food-04', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'AVOCADO TOAST', tabooWords: ['Bread', 'Green', 'Brunch', 'Mash', 'Egg'] },
  { id: 'cp-food-05', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'SUSHI ROLL', tabooWords: ['Fish', 'Rice', 'Seaweed', 'Soy', 'Chopsticks'] },
  { id: 'cp-food-06', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'OLD FASHIONED', tabooWords: ['Bourbon', 'Whiskey', 'Bitters', 'Orange', 'Cherry'] },
  { id: 'cp-food-07', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'TACO TUESDAY', tabooWords: ['Mexican', 'Shell', 'Salsa', 'Week', 'Beef'] },
  { id: 'cp-food-08', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'TIRAMISU', tabooWords: ['Italian', 'Dessert', 'Coffee', 'Ladyfingers', 'Cream'] },
  { id: 'cp-food-09', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'SOURDOUGH', tabooWords: ['Bread', 'Starter', 'Crust', 'Bake', 'Tangy'] },
  { id: 'cp-food-10', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'MIMOSA', tabooWords: ['Champagne', 'Orange', 'Juice', 'Brunch', 'Glass'] },
  { id: 'cp-food-11', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'RAMEN', tabooWords: ['Noodles', 'Broth', 'Japanese', 'Soup', 'Egg'] },
  { id: 'cp-food-12', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'BUFFALO WINGS', tabooWords: ['Chicken', 'Spicy', 'Sauce', 'Ranch', 'Celery'] },
  { id: 'cp-food-13', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'GUACAMOLE', tabooWords: ['Avocado', 'Dip', 'Chips', 'Lime', 'Cilantro'] },
  { id: 'cp-food-14', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'CROISSANT', tabooWords: ['French', 'Pastry', 'Butter', 'Flaky', 'Bakery'] },
  { id: 'cp-food-15', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'COLD BREW', tabooWords: ['Coffee', 'Iced', 'Steep', 'Caffeine', 'Strong'] },
  { id: 'cp-food-16', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'PHILLY CHEESESTEAK', tabooWords: ['Beef', 'Roll', 'Onions', 'Melted', 'Sandwich'] },
  { id: 'cp-food-17', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'GELATO', tabooWords: ['Italian', 'Ice Cream', 'Scoop', 'Sweet', 'Cold'] },
  { id: 'cp-food-18', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'BLOODY MARY', tabooWords: ['Tomato', 'Vodka', 'Brunch', 'Spicy', 'Celery'] },
  { id: 'cp-food-19', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'FONDUE', tabooWords: ['Melted', 'Cheese', 'Pot', 'Dip', 'Bread'] },
  { id: 'cp-food-20', deckName: 'food_drink', isLifestyleOnly: false, targetWord: 'MATCHA LATTE', tabooWords: ['Green', 'Tea', 'Powder', 'Milk', 'Japanese'] },

  // Movies & TV (20)
  { id: 'cp-mov-01', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'THE OFFICE', tabooWords: ['Dunder', 'Michael', 'Paper', 'Scranton', 'Jim'] },
  { id: 'cp-mov-02', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'JURASSIC PARK', tabooWords: ['Dinosaurs', 'Island', 'Raptor', 'Spielberg', 'Amber'] },
  { id: 'cp-mov-03', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'BREAKING BAD', tabooWords: ['Walter', 'Albuquerque', 'Chemistry', 'Jesse', 'RV'] },
  { id: 'cp-mov-04', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'TITANIC', tabooWords: ['Ship', 'Iceberg', 'Jack', 'Rose', 'Sink'] },
  { id: 'cp-mov-05', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'STRANGER THINGS', tabooWords: ['Upside', 'Hawkins', 'Eleven', 'Eighties', 'Monster'] },
  { id: 'cp-mov-06', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'TOP GUN', tabooWords: ['Jet', 'Maverick', 'Cruise', 'Pilot', 'Navy'] },
  { id: 'cp-mov-07', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'PLOT TWIST', tabooWords: ['Surprise', 'Ending', 'Story', 'Shock', 'Secret'] },
  { id: 'cp-mov-08', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'CLIFFHANGER', tabooWords: ['Finale', 'Season', 'Suspense', 'Wait', 'Next'] },
  { id: 'cp-mov-09', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'THE GODFATHER', tabooWords: ['Mafia', 'Corleone', 'Mob', 'Offer', 'Brando'] },
  { id: 'cp-mov-10', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'FORREST GUMP', tabooWords: ['Run', 'Chocolates', 'Bench', 'Hanks', 'Shrimp'] },
  { id: 'cp-mov-11', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'THE MATRIX', tabooWords: ['Neo', 'Pill', 'Simulation', 'Keanu', 'Bullet'] },
  { id: 'cp-mov-12', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'FRIENDS', tabooWords: ['Central Perk', 'Six', 'Apartment', 'Rachel', 'Couch'] },
  { id: 'cp-mov-13', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'STAR WARS', tabooWords: ['Jedi', 'Lightsaber', 'Force', 'Vader', 'Space'] },
  { id: 'cp-mov-14', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'SHARK TANK', tabooWords: ['Investors', 'Pitch', 'Deal', 'Equity', 'Business'] },
  { id: 'cp-mov-15', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'CAMEO', tabooWords: ['Surprise', 'Actor', 'Brief', 'Guest', 'Appearance'] },
  { id: 'cp-mov-16', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'BOX OFFICE', tabooWords: ['Ticket', 'Theater', 'Weekend', 'Sales', 'Millions'] },
  { id: 'cp-mov-17', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'STUNT DOUBLE', tabooWords: ['Dangerous', 'Action', 'Actor', 'Fall', 'Replace'] },
  { id: 'cp-mov-18', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'GAME OF THRONES', tabooWords: ['Dragons', 'Iron', 'Winter', 'Stark', 'Kingdom'] },
  { id: 'cp-mov-19', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'POST-CREDITS SCENE', tabooWords: ['Marvel', 'Wait', 'Theater', 'End', 'Teaser'] },
  { id: 'cp-mov-20', deckName: 'movies_tv', isLifestyleOnly: false, targetWord: 'SITCOM', tabooWords: ['Comedy', 'Laugh', 'Episode', 'Half-Hour', 'Cast'] },

  // Nightlife & Social (20)
  { id: 'cp-night-01', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'KARAOKE', tabooWords: ['Sing', 'Lyrics', 'Microphone', 'Stage', 'Screen'] },
  { id: 'cp-night-02', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'HAPPY HOUR', tabooWords: ['Discount', 'Drinks', 'Work', 'Five', 'Bar'] },
  { id: 'cp-night-03', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'SPEAKEASY', tabooWords: ['Hidden', 'Password', 'Prohibition', 'Cocktail', 'Secret'] },
  { id: 'cp-night-04', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'ROOFTOP BAR', tabooWords: ['View', 'Skyline', 'Elevator', 'Patio', 'Drinks'] },
  { id: 'cp-night-05', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'PUB CRAWL', tabooWords: ['Bars', 'Walk', 'Stops', 'Group', 'Beer'] },
  { id: 'cp-night-06', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'BOUNCER', tabooWords: ['Door', 'ID', 'Club', 'Line', 'Security'] },
  { id: 'cp-night-07', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'VIP BOOTH', tabooWords: ['Bottle', 'Table', 'Velvet', 'Rope', 'Reserved'] },
  { id: 'cp-night-08', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'DISCO BALL', tabooWords: ['Mirror', 'Spin', 'Ceiling', 'Dance', 'Lights'] },
  { id: 'cp-night-09', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'ICEBREAKER', tabooWords: ['Meet', 'Strangers', 'Prompt', 'Talk', 'Awkward'] },
  { id: 'cp-night-10', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'LAST CALL', tabooWords: ['Closing', 'Bartender', 'Final', 'Order', 'Night'] },
  { id: 'cp-night-11', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'COVER CHARGE', tabooWords: ['Cash', 'Door', 'Entry', 'Fee', 'Pay'] },
  { id: 'cp-night-12', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'WINGMAN', tabooWords: ['Friend', 'Help', 'Introduce', 'Backup', 'Flirt'] },
  { id: 'cp-night-13', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'DJ BOOTH', tabooWords: ['Mix', 'Music', 'Turntable', 'Beat', 'Request'] },
  { id: 'cp-night-14', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'PHOTO BOOTH', tabooWords: ['Strip', 'Props', 'Pose', 'Flash', 'Print'] },
  { id: 'cp-night-15', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'TRIVIA NIGHT', tabooWords: ['Team', 'Questions', 'Host', 'Points', 'Bar'] },
  { id: 'cp-night-16', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'PLUS ONE', tabooWords: ['Guest', 'Invite', 'Bring', 'Date', 'Party'] },
  { id: 'cp-night-17', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'CHEERS', tabooWords: ['Toast', 'Glasses', 'Clink', 'Celebrate', 'Drink'] },
  { id: 'cp-night-18', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'NEON SIGN', tabooWords: ['Glow', 'Wall', 'Quote', 'Bright', 'Tube'] },
  { id: 'cp-night-19', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'VALET PARKING', tabooWords: ['Keys', 'Car', 'Tip', 'Front', 'Ticket'] },
  { id: 'cp-night-20', deckName: 'nightlife_social', isLifestyleOnly: false, targetWord: 'AFTERPARTY', tabooWords: ['Late', 'Continue', 'Next', 'Club', 'Morning'] },

  // Everyday (20)
  { id: 'cp-ev-01', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'ALARM CLOCK', tabooWords: ['Wake', 'Morning', 'Snooze', 'Ring', 'Bed'] },
  { id: 'cp-ev-02', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'GROUP CHAT', tabooWords: ['Text', 'Messages', 'Phone', 'Mute', 'Friends'] },
  { id: 'cp-ev-03', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'SELF-CHECKOUT', tabooWords: ['Grocery', 'Scan', 'Bag', 'Machine', 'Beep'] },
  { id: 'cp-ev-04', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'PARALLEL PARKING', tabooWords: ['Car', 'Curb', 'Reverse', 'Space', 'Street'] },
  { id: 'cp-ev-05', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'SNOOZE BUTTON', tabooWords: ['Nine', 'Sleep', 'Alarm', 'Bed', 'Morning'] },
  { id: 'cp-ev-06', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'PASSPORT', tabooWords: ['Travel', 'Airport', 'Stamp', 'Country', 'Book'] },
  { id: 'cp-ev-07', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'UMBRELLA', tabooWords: ['Rain', 'Wet', 'Open', 'Handle', 'Storm'] },
  { id: 'cp-ev-08', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'WIFI PASSWORD', tabooWords: ['Internet', 'Router', 'Connect', 'Letters', 'Network'] },
  { id: 'cp-ev-09', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'ASTRONAUT', tabooWords: ['Space', 'Moon', 'NASA', 'Suit', 'Rocket'] },
  { id: 'cp-ev-10', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'ELEVATOR PITCH', tabooWords: ['Short', 'Seconds', 'Sell', 'Idea', 'Summary'] },
  { id: 'cp-ev-11', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'CARPOOL LANE', tabooWords: ['Highway', 'Two', 'Traffic', 'Fast', 'Diamond'] },
  { id: 'cp-ev-12', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'JIGSAW PUZZLE', tabooWords: ['Pieces', 'Box', 'Edge', 'Corner', 'Fit'] },
  { id: 'cp-ev-13', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'NOISE CANCELLING', tabooWords: ['Headphones', 'Quiet', 'Flight', 'Block', 'Sound'] },
  { id: 'cp-ev-14', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'ROAD TRIP', tabooWords: ['Drive', 'Snacks', 'Playlist', 'Highway', 'Map'] },
  { id: 'cp-ev-15', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'BOARDING PASS', tabooWords: ['Flight', 'Gate', 'Seat', 'Airport', 'Scan'] },
  { id: 'cp-ev-16', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'THERMOSTAT', tabooWords: ['Heat', 'Cool', 'Degrees', 'Wall', 'Air'] },
  { id: 'cp-ev-17', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'TOOTHBRUSH', tabooWords: ['Paste', 'Mouth', 'Clean', 'Morning', 'Bristles'] },
  { id: 'cp-ev-18', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'LAUNDRY DAY', tabooWords: ['Wash', 'Fold', 'Dryer', 'Soap', 'Basket'] },
  { id: 'cp-ev-19', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'WINDOW SEAT', tabooWords: ['Airplane', 'View', 'Clouds', 'Aisle', 'Lean'] },
  { id: 'cp-ev-20', deckName: 'everyday', isLifestyleOnly: false, targetWord: 'BATTERY SAVER', tabooWords: ['Phone', 'Percent', 'Low', 'Charge', 'Power'] },

  // After Dark (20, SwingSet Lifestyle-only)
  { id: 'cp-ad-01', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'BLINDFOLD', tabooWords: ['Eyes', 'Sight', 'Silk', 'Cover', 'Dark'] },
  { id: 'cp-ad-02', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'TRUTH OR DARE', tabooWords: ['Game', 'Question', 'Challenge', 'Spin', 'Choice'] },
  { id: 'cp-ad-03', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'MASQUERADE', tabooWords: ['Mask', 'Ball', 'Mystery', 'Costume', 'Eyes'] },
  { id: 'cp-ad-04', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'HOTEL KEYCARD', tabooWords: ['Room', 'Door', 'Swipe', 'Lobby', 'Check-In'] },
  { id: 'cp-ad-05', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'PRIVATE POOL', tabooWords: ['Swim', 'Backyard', 'Water', 'Night', 'Cabana'] },
  { id: 'cp-ad-06', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'LATE CHECKOUT', tabooWords: ['Hotel', 'Noon', 'Morning', 'Sleep', 'Front Desk'] },
  { id: 'cp-ad-07', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'SECRET CRUSH', tabooWords: ['Like', 'Hide', 'Flirt', 'Blush', 'Admirer'] },
  { id: 'cp-ad-08', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'CHAMPAGNE ROOM', tabooWords: ['Bubbly', 'VIP', 'Curtain', 'Lounge', 'Glass'] },
  { id: 'cp-ad-09', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'SPEED DATING', tabooWords: ['Bell', 'Timer', 'Minutes', 'Table', 'Switch'] },
  { id: 'cp-ad-10', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'MOOD LIGHTING', tabooWords: ['Dim', 'Candles', 'Glow', 'Lamp', 'Vibe'] },
  { id: 'cp-ad-11', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'SKINNY DIPPING', tabooWords: ['Swim', 'Pool', 'Clothes', 'Midnight', 'Water'] },
  { id: 'cp-ad-12', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'HOT TUB', tabooWords: ['Bubbles', 'Warm', 'Jets', 'Soak', 'Steam'] },
  { id: 'cp-ad-13', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'SILK ROBE', tabooWords: ['Belt', 'Smooth', 'Lounge', 'Morning', 'Wear'] },
  { id: 'cp-ad-14', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'DRESS CODE', tabooWords: ['Outfit', 'Rules', 'Club', 'Wear', 'Attire'] },
  { id: 'cp-ad-15', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'CODE WORD', tabooWords: ['Secret', 'Signal', 'Safe', 'Pause', 'Phrase'] },
  { id: 'cp-ad-16', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'PENTHOUSE SUITE', tabooWords: ['Top', 'Floor', 'Elevator', 'Luxury', 'View'] },
  { id: 'cp-ad-17', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'BODY PAINT', tabooWords: ['Brush', 'Color', 'Art', 'Skin', 'Glow'] },
  { id: 'cp-ad-18', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'SPIN THE BOTTLE', tabooWords: ['Circle', 'Point', 'Floor', 'Glass', 'Turn'] },
  { id: 'cp-ad-19', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'DO NOT DISTURB', tabooWords: ['Sign', 'Handle', 'Hotel', 'Door', 'Knock'] },
  { id: 'cp-ad-20', deckName: 'after_dark', isLifestyleOnly: true, targetWord: 'SLOW DANCE', tabooWords: ['Music', 'Close', 'Hold', 'Song', 'Floor'] },
];

const SHORT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function getAvailableCatchPhraseDecks(
  isLifestyleEvent: boolean
): CatchPhraseDeckDefinition[] {
  return CATCHPHRASE_DECKS.filter(
    (deck) => isLifestyleEvent || !deck.isLifestyleOnly
  );
}

export function getCardsForDeck(
  deckId: CatchPhraseDeckId,
  isLifestyleEvent: boolean,
  sourceCards: CatchPhraseCard[] = CATCHPHRASE_CARDS
): CatchPhraseCard[] {
  const safePool = sourceCards.filter(
    (card) => isLifestyleEvent || !card.isLifestyleOnly
  );
  if (deckId === 'mixed') {
    return safePool;
  }
  const filtered = safePool.filter((card) => card.deckName === deckId);
  return filtered.length > 0 ? filtered : safePool;
}

export function pickNextCatchPhraseCard(
  pool: CatchPhraseCard[],
  usedIds: string[],
  currentId?: string | null
): { card: CatchPhraseCard; nextUsedIds: string[] } {
  const source = pool.length > 0 ? pool : CATCHPHRASE_CARDS.filter((c) => !c.isLifestyleOnly);
  const unused = source.filter(
    (c) => !usedIds.includes(c.id) && c.id !== currentId
  );
  const candidates =
    unused.length > 0
      ? unused
      : source.filter((c) => c.id !== currentId);
  const finalPool = candidates.length > 0 ? candidates : source;
  const chosen = finalPool[Math.floor(Math.random() * finalPool.length)];
  const nextUsedIds = unused.length > 0 ? [...usedIds, chosen.id] : [chosen.id];
  return { card: chosen, nextUsedIds };
}

export function generateShortCode3(usedCodes: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 3; i++) {
      code +=
        SHORT_CODE_ALPHABET[
          Math.floor(Math.random() * SHORT_CODE_ALPHABET.length)
        ];
    }
    if (!usedCodes.has(code)) {
      usedCodes.add(code);
      return code;
    }
  }
  const fallback = `P${Math.floor(10 + Math.random() * 89)}`;
  usedCodes.add(fallback);
  return fallback;
}
