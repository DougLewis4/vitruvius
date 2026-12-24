// The quote and the statue of the day, used by Firma and Utilis so both sections always show the same ones.
// Edit the list here and both apps pick it up the next time they open (each keeps an offline
// copy and refreshes it in the background, so it can take one extra open to appear).
//
// How the day's quote is picked: count the days since 1 January 1970 for today's date, and take
// that number's place in the list (wrapping round). Everyone sees the same quote on the same date.

export const QUOTES = [
  { text: "You have power over your mind — not outside events. Realize this, and you will find strength.", author: "Marcus Aurelius" },
  { text: "Difficulties strengthen the mind, as labor does the body.", author: "Seneca" },
  { text: "First say to yourself what you would be; then do what you have to do.", author: "Epictetus" },
  { text: "The impediment to action advances action. What stands in the way becomes the way.", author: "Marcus Aurelius" },
  { text: "It is not because things are difficult that we do not dare; it is because we do not dare that they are difficult.", author: "Seneca" },
  { text: "No great thing is created suddenly.", author: "Epictetus" },
  { text: "Waste no more time arguing about what a good man should be. Be one.", author: "Marcus Aurelius" },
  { text: "As long as you live, keep learning how to live.", author: "Seneca" },
  { text: "Difficulties are things that show a person what they are.", author: "Epictetus" },
  { text: "We suffer more often in imagination than in reality.", author: "Seneca" },
  { text: "Confine yourself to the present.", author: "Marcus Aurelius" },
  { text: "It is a disgrace to grow old through sheer carelessness before seeing what manner of man you may become by developing your bodily strength and beauty to their highest limit.", author: "Socrates" }
];

// Days since 1970 for today's date in the phone's own time zone; it ticks over at local midnight
export function dayNumber() {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

// The quote for today: Firma's welcome screen, and Utilis all day
export function morningQuote() { return QUOTES[dayNumber() % QUOTES.length]; }

// The statue of the day. Both apps list the same five statues in the same order
// (images/statue-*.webp), so passing the list's length gives both apps the same picture.
export function statueNumber(count) { return (dayNumber() + 2) % count; }

// Firma's end-of-workout quote, offset by half the list so it never matches the morning one
export function closingQuote() { return QUOTES[(dayNumber() + Math.floor(QUOTES.length / 2)) % QUOTES.length]; }
