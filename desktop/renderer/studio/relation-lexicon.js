/* Vocab Master — a small, hand-checked list of opposites, same-meaning words and word families for primary
 * classes (pure data). It is the free, offline half of the word pool's suggestions: the other half comes from the
 * Cambridge Primary Path word bank itself (studio/word-pool.js). Every entry is an everyday word a Greek
 * A–E Senior class can meet; a sense that would mislead (light ↔ dark vs light ↔ heavy) lists both opposites.
 * Format: "a|b" pairs (opposites, both ways), "a|b|c" groups (same meaning, each with the others; "_" is a space),
 * "head: d1, d2" (word families, the head's family). "word:n" (or v, adj, adv) limits a pair to that sense of the word:
 * "present:n|gift" is offered for the noun present, never for the verb. */

const OPPOSITES = `
big|small tall|short long|short hot|cold warm:adj|cool:adj happy|sad old|new old|young fast:adj|slow quickly|slowly
clean|dirty rich|poor heavy|light:adj full|empty wet|dry hard:adj|soft hard:adj|easy easy|difficult strong|weak loud|quiet
loudly|quietly noisy|quiet thick|thin fat|thin wide|narrow deep|shallow high|low safe|dangerous tidy|messy
neat|messy healthy|unhealthy healthy|sick beautiful|ugly pretty|ugly brave|scared early|late first|last
the_same|different similar|different true|false real|imaginary real|make-believe interesting|boring
exciting|boring funny|serious useful|useless possible|impossible careful|careless helpful|unhelpful
friendly|unfriendly polite|rude kind:adj|unkind kind:adj|cruel generous|selfish lucky|unlucky common|rare
ordinary|special ordinary|unusual usual|unusual normal|strange popular|unpopular visible|invisible
inside|outside indoors|outdoors indoor|outdoor upstairs|downstairs forward|backward always|never
together|alone alive|dead live:v|die sweet|sour sweet|bitter dark:adj|light:adj dark|bright bright|dull shiny|dull
sharp|blunt rough|smooth loose|tight calm|nervous relaxed|nervous relaxed|stressed excited|bored
interested|bored confident|shy positive|negative affirmative|negative temporary|permanent ancient|modern
old-fashioned|modern traditional|modern natural|man-made natural|artificial renewable|non-renewable
legal|illegal local|global national|international male|female wild|tame cloudy|sunny rainy|sunny
polluted|clean hungry|full asleep|awake tired|energetic exhausted|energetic few|many huge|tiny
enormous|tiny gentle|rough terrible|wonderful awful|wonderful delicious|disgusting tasty|disgusting
honest|dishonest responsible|irresponsible active|inactive peaceful|violent correct|wrong right:adj|wrong:adj
right:adj|left:adj correctly|wrongly happily|sadly cheap|expensive empty|full open:adj|closed open:v|close:v
win|lose find|lose buy|sell give|take push|pull appear|disappear agree|disagree like|dislike love|hate
remember|forget accept|refuse arrive|leave come|go enter|leave start|finish begin|end start|stop
laugh|cry whisper|shout ask:v|answer:v borrow|lend teach|learn build|destroy create|destroy save:v|waste:v
save:v|spend:v sink:v|float:v rise:v|fall:v increase|decrease include|exclude cover:v|uncover hide:v|show:v 
 attack|defend protect|harm heat:v|cool:v melt|freeze sit:v|stand:v up|down uphill|downhill
day|night morning|evening summer|winter beginning|end question:n|answer:n friend|enemy success|failure
war|peace noise|silence top:n|bottom:n front:n|back:n entrance|exit north|south east|west boy|girl man|woman
king|queen brother|sister mother|father son|daughter husband|wife past|future before|after
above|below over|under near|far here|there fiction|nonfiction import|export land:n|sea:n
`;

const SAME_MEANING = `
big|large huge|enormous|giant small|little happy|glad sad|unhappy angry|mad scared|afraid|frightened
brave|courageous clever|smart|intelligent quick|fast wonderful|amazing|fantastic|brilliant|awesome
awful|terrible|horrible delicious|tasty|yummy tired|exhausted rich|wealthy gift|present:n shop:n|store:n
film|movie autumn|fall:n rubbish|trash|garbage holiday|vacation kid|child bug|insect quiet|silent
calm|peaceful strange|weird|odd scary|frightening sick|ill fix:v|repair:v choose:v|pick:v collect|gather
shut|close:v hurry|rush candy|sweets cookie|biscuit pants|trousers sofa|couch correct|right wrong|incorrect
also|too maybe|perhaps nearly|almost below|under above|over near:adj|close:adj discover|find rescue|save:v
guard|protect ordinary|normal|usual neat|tidy messy|untidy noisy|loud kind:adj|nice shout|yell begin|start
finish|end talk|speak trip:n|journey rock:n|stone road|street unusual|strange famous|well-known look:v|appear
own|have reply|answer enormous|massive fabulous|wonderful incredible|amazing unique|special
`;

const FAMILIES = `
happy: happiness, happily, unhappy
sad: sadness, sadly
kind: kindness, kindly, unkind
quick: quickly
slow: slowly
loud: loudly
quiet: quietly
careful: carefully, careless
care: careful, careless, caring
help: helpful, helper, helpless, unhelpful
use: useful, useless, user
color: colorful, colorless
beauty: beautiful, beautifully
beautiful: beauty, beautifully
danger: dangerous
dangerous: danger
friend: friendly, friendship, unfriendly
friendly: friend, friendship, unfriendly
teach: teacher
paint: painter, painting
sing: singer, song
dance: dancer
write: writer, writing
read: reader, reading
play: player, playful
drive: driver
farm: farmer
swim: swimmer
run: runner
win: winner
act: actor, action, active
invent: inventor, invention
explore: explorer, exploration
discover: discovery
decide: decision
describe: description, descriptive
imagine: imagination, imaginary
protect: protection
collect: collection, collector
create: creation, creative
pollute: pollution, polluted
recycle: recycling, recyclable
enjoy: enjoyable
excite: excited, exciting, excitement
bore: bored, boring
interest: interested, interesting
amaze: amazing, amazed
surprise: surprised, surprising
worry: worried
scare: scared, scary
frighten: frightened, frightening
health: healthy, unhealthy
healthy: health, unhealthy
sun: sunny
rain: rainy
wind: windy
snow: snowy
cloud: cloudy
fog: foggy
noise: noisy
dirt: dirty
luck: lucky, unlucky, luckily
lucky: luck, luckily, unlucky
hunger: hungry
hungry: hunger
thirst: thirsty
strong: strength
long: length
wide: width
deep: depth
high: height
grow: growth
die: death, dead
live: life, alive, lively
breathe: breath
important: importance
different: difference
famous: fame
music: musician, musical
magic: magical, magician
science: scientist, scientific
art: artist
nature: natural
tradition: traditional
environment: environmental
nation: national
person: personal
power: powerful
peace: peaceful
hope: hopeful
pain: painful
wonder: wonderful
respect: respectful
responsible: responsibility
possible: possibility, impossible
comfort: comfortable
build: builder, building
garden: gardener
travel: traveler
visit: visitor
photograph: photographer
bake: baker, bakery
clean: cleaner
tidy: untidy
agree: agreement, disagree
move: movement
communicate: communication
celebrate: celebration
compete: competition, competitor
produce: production, product
survive: survival, survivor
develop: development
improve: improvement
organize: organization
invite: invitation
explain: explanation
prepare: preparation
erupt: eruption
destroy: destruction
migrate: migration
observe: observation
predict: prediction
investigate: investigation
connect: connection
express: expression
perform: performance, performer
appear: appearance, disappear
dark: darkness
brave: bravery, bravely
safe: safety, safely
soft: softly
true: truth
real: really
final: finally
usual: usually, unusual
natural: naturally
regular: regularly
correct: correctly
clear: clearly
sudden: suddenly
easy: easily
clever: cleverly
`;

const words = (s) => String(s).trim().split(/\s+/).filter(Boolean).map((x) => x.replace(/_/g, " "));
/** "present:n" → ["present", "n"]: the part of speech a sense needs (n, v, adj, adv), when the word has several. */
const split = (w) => { const [t, pos = ""] = String(w).split(":"); return [t, pos]; };
const push = (map, a, b) => {
  const [head, pos] = split(a);
  const [term] = split(b);
  const k = head.toLowerCase();
  if (k === term.toLowerCase()) return;
  if (!map.has(k)) map.set(k, []);
  if (!map.get(k).some((t) => t.term.toLowerCase() === term.toLowerCase())) map.get(k).push({ term, pos });
};

/** The word-bank types a sense ("n", "v", "adj", "adv") stands for. */
export const POS_TYPES = { n: ["n."], v: ["v.", "phr. v.", "modal v."], adj: ["adj."], adv: ["adv."] };
/** The terms for a word whose type (from the word bank: "n.", "v." …) fits the sense, as plain words. */
export function lexTerms(map, english, type = "") {
  return (map.get(String(english || "").trim().toLowerCase()) || []).filter((e) => !e.pos || !type || POS_TYPES[e.pos]?.includes(type)).map((e) => e.term);
}

/** english (lower case) → opposites [{ term, pos }] (pos: the sense of the word it needs, or "") */
export const LEX_OPPOSITES = new Map();
/** english (lower case) → same-meaning words [{ term, pos }] */
export const LEX_SYNONYMS = new Map();
/** english (lower case) → word family [{ term, pos }] */
export const LEX_FAMILIES = new Map();

for (const pair of words(OPPOSITES)) {
  const [a, b] = pair.split("|");
  if (a && b) { push(LEX_OPPOSITES, a, b); push(LEX_OPPOSITES, b, a); }
}
for (const group of words(SAME_MEANING)) {
  const ws = group.split("|");
  for (const a of ws) for (const b of ws) push(LEX_SYNONYMS, a, b);
}
for (const line of FAMILIES.trim().split(/\n+/)) {
  const [head, rest] = line.split(":");
  for (const t of String(rest || "").split(",")) if (t.trim()) push(LEX_FAMILIES, head.trim(), t.trim());
}
