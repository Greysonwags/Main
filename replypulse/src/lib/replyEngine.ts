import type { BusinessSettings, Review, Tone } from '../types';
import { countWords, ruleEffects, type RuleEffects } from './rules';

/**
 * Demo reply engine. Builds a draft from three things: the tone, the details
 * of the review, and the business's voice rules. It runs offline so a live
 * demo never waits on a network. services/replies.ts is where Claude replaces it.
 */
export interface ReplyRequest {
  review: Pick<Review, 'author' | 'rating' | 'context'>;
  settings: BusinessSettings;
  tone: Tone;
  /** Each step gives a differently worded draft. */
  variant: number;
}

type Band = 'negative' | 'mixed' | 'positive';
type Options = [string, string, string];

interface ToneVoice {
  greet: string;
  greetNoName: string;
  negative: { open: Options; noFault: Options; body: Options; next: Options };
  mixed: { open: Options; body: Options; next: Options };
  positive: { open: Options; body: Options; niggle: Options; credit: Options };
  /** Healthcare wording. Never confirms that the reviewer is a patient. */
  safe: { negativeOpen: Options; negativeNext: Options; mixedOpen: Options; positiveOpen: Options; positiveClose: Options };
  invite: Options;
}

const VOICES: Record<Tone, ToneVoice> = {
  professional: {
    greet: 'Hello {name},',
    greetNoName: 'Hello,',
    negative: {
      open: [
        "Thank you for taking the time to write. I'm sorry about {issue}.",
        'I appreciate you telling us about this, and I apologize for {issue}.',
        "Thank you for the candid feedback. I'm sorry about {issue}.",
      ],
      noFault: [
        'Thank you for taking the time to write. I take what you describe seriously.',
        'I appreciate you telling us about this, and I want to understand it fully.',
        'Thank you for the candid feedback. It has my full attention.',
      ],
      body: ['{standard}', '{standard} That is the standard I hold us to.', 'I want to be clear about what you should expect from us. {standard}'],
      next: [
        'I would like to {nextStep}. Please {contact}.',
        'With your permission, I would like to {nextStep}. You can {contact}.',
        'My next step is to {nextStep}. When you have a moment, please {contact}.',
      ],
    },
    mixed: {
      open: [
        'Thank you for the balanced review. I am pleased that {praise}.',
        'I appreciate the detail here. It is good to know that {praise}.',
        'Thank you for sharing both sides. I am glad that {praise}.',
      ],
      body: ["I'm also sorry about {issue}. {standard}", 'I apologize for {issue}. {standard}', 'You also raised a fair point, and I apologize for {issue}. {standard}'],
      next: ['I would like to {nextStep}. Please {softContact}.', 'If you are open to it, I would like to {nextStep}. You can {softContact}.', 'Our next step is to {nextStep}. Please {softContact} if there is more we should know.'],
    },
    positive: {
      open: ['Thank you for the thoughtful review.', 'Thank you for taking the time to share this.', 'We appreciate the kind words.'],
      body: ['We are pleased that {praise}.', 'It is good to hear that {praise}.', 'We are glad that {praise}.'],
      niggle: ['Your point about {issue} is a fair one, and we are working on it.', 'We have also noted what you said about {issue}.', 'Thank you as well for the honest note about {issue}.'],
      credit: ['I will share your note with {credit}.', 'I will make sure your comments reach {credit}.', 'Your words will go straight to {credit}.'],
    },
    safe: {
      negativeOpen: [
        "Thank you for the feedback. Privacy rules keep us from discussing anyone's care in public, but I can speak to how we work.",
        'I appreciate you raising this. We cannot discuss individual situations here because of privacy rules, and I do take this seriously.',
        'Thank you for writing. Privacy law limits what we can say online, though I can tell you what we stand for.',
      ],
      negativeNext: ['I would welcome a private conversation. Please {contact}.', 'I would like to look into this personally. Please {contact}.', 'I would like to hear more and help. When you have a moment, please {contact}.'],
      mixedOpen: ['Thank you for the balanced feedback.', 'I appreciate the detail in this review.', 'Thank you for sharing both sides.'],
      positiveOpen: ['Thank you for the kind words.', 'Thank you for taking the time to write this.', 'We appreciate you sharing this.'],
      positiveClose: ['I will share this with the whole team.', 'Comments like this mean a great deal to our team.', 'I will read this out at our next team meeting.'],
    },
    invite: ['We hope to welcome you back soon.', 'We look forward to your next visit.', 'You are welcome back any time.'],
  },
  warm: {
    greet: 'Hi {name},',
    greetNoName: 'Hi there,',
    negative: {
      open: ["I'm so sorry about {issue}.", 'Thank you for telling us, and I am truly sorry about {issue}.', "This was hard to read, and I'm so sorry about {issue}."],
      noFault: ['Thank you for telling us. I can hear how frustrating this was.', 'This was hard to read, and I am so glad you told us.', 'Thank you for being open about this. It matters to me.'],
      body: ['{standard} You deserved that from us.', '{standard}', 'We care a lot about getting this right. {standard}'],
      next: ["I'd really like to {nextStep}. Please {contact}. I would love to hear from you.", "If you'll let me, I'd like to {nextStep}. You can {contact} any time.", "I'd like to {nextStep}, and I'd like to do it personally. Please {contact}."],
    },
    mixed: {
      open: ["Thank you for such an honest review. I'm so glad that {praise}.", 'I really appreciate you writing this. It makes me happy that {praise}.', 'Thank you for sharing this with us. I love hearing that {praise}.'],
      body: ["And I'm sorry about {issue}. {standard}", "I'm sorry, too, about {issue}. {standard}", 'I hear you on the rest, and I am sorry about {issue}. {standard}'],
      next: ["I'd love to {nextStep}. Please {softContact}.", "We'd like to {nextStep}. Just {softContact}.", "Next, we're going to {nextStep}. If there's more we should know, please {softContact}."],
    },
    positive: {
      open: ['Thank you so much! This made our day.', 'What a lovely note to read. Thank you!', 'Thank you for this! It put a smile on all our faces.'],
      body: ["I'm so happy that {praise}.", 'I love that {praise}.', "It means so much to hear that {praise}."],
      niggle: ['And we hear you on {issue}!', 'Thank you, too, for being honest about {issue}.', "We're also thinking about what you said on {issue}."],
      credit: ["I can't wait to share this with {credit}.", 'This is going straight to {credit}.', "I'm passing your kind words on to {credit}."],
    },
    safe: {
      negativeOpen: ["I'm sorry to read this, and I'm glad you told us. Privacy rules mean we can't talk about anyone's care here.", "Thank you for being open about this. We can't go into personal details online, but I care about what you wrote.", "This was hard to read. Privacy rules limit what I can say here, but I do want to help."],
      negativeNext: ["I'd really like to talk. Please {contact}.", "I'd love the chance to listen. Please {contact} any time.", "Let's talk privately. Please {contact}, and I'll make the time."],
      mixedOpen: ['Thank you for such an honest review.', 'I really appreciate you writing this.', 'Thank you for sharing this with us.'],
      positiveOpen: ['Thank you so much for these kind words!', 'What a lovely note. Thank you!', 'Thank you for this! It made our whole team smile.'],
      positiveClose: ["I can't wait to share this with everyone here.", 'Notes like this keep our team going.', "I'm reading this one out loud at our morning huddle."],
    },
    invite: ["We can't wait to have you back.", 'Come back and see us soon!', "There's always a spot for you here."],
  },
  direct: {
    greet: '{name},',
    greetNoName: 'Hello,',
    negative: {
      open: ["you're right to be upset, and I'm sorry. There is no excuse for {issue}.", "I'm sorry. I take full responsibility for {issue}.", "I'm sorry about {issue}. That is on us."],
      noFault: ['I hear you, and I want to get to the bottom of this.', "I've read this carefully, and I'm looking into it today.", 'thank you for being straight with us. I want to fix this.'],
      body: ['{standard} That did not happen here.', "{standard} We didn't do that for you.", '{standard} We fell short.'],
      next: ["I'd like to {nextStep}. {Contact}.", 'I want to {nextStep}. Please {contact}. It comes straight to me.', "Here's what I want to do: {nextStep}. {Contact} and we'll set it up."],
    },
    mixed: {
      open: ["thanks for being straight with us. I'm glad that {praise}.", 'I appreciate the honest review. Good to know that {praise}.', 'fair review. I am glad that {praise}.'],
      body: ["I'm sorry about {issue}. {standard}", 'No excuses for {issue}. {standard}', 'I apologize for {issue}. {standard}'],
      next: ["I'd like to {nextStep}. {SoftContact}.", 'I want to {nextStep}. Please {softContact}.', "We're going to {nextStep}. {SoftContact} if we missed anything."],
    },
    positive: {
      open: ['thank you.', 'thanks for taking the time to write this.', 'we appreciate this.'],
      body: ['Good to hear that {praise}.', "I'm glad that {praise}.", 'It matters to us that {praise}.'],
      niggle: ["You're right about {issue}. We're working on it.", 'Point taken on {issue}.', 'Fair comment on {issue}, too.'],
      credit: ["I'm showing this to {credit} today.", 'This goes straight to {credit}.', 'The credit belongs to {credit}.'],
    },
    safe: {
      negativeOpen: ["I'm sorry to read this. Privacy rules stop me from discussing details here.", "I take this seriously. I can't discuss anyone's care in public.", 'thank you for being direct. Privacy law limits what I can say here.'],
      negativeNext: ['I want to hear this from you. Please {contact}.', '{Contact}. It comes straight to me.', "Let's fix this privately. Please {contact}."],
      mixedOpen: ['thanks for being straight with us.', 'I appreciate the honest review.', 'fair review, thank you.'],
      positiveOpen: ['thank you.', 'thanks for taking the time to write this.', 'we appreciate this.'],
      positiveClose: ['The team will see this today.', 'This goes up on our break room wall.', "I'm sharing this with everyone here."],
    },
    invite: ['Come back soon.', "We'll be here when you're ready to come back.", 'Hope to see you again.'],
  },
  casual: {
    greet: 'Hey {name},',
    greetNoName: 'Hey there,',
    negative: {
      open: ["really sorry about {issue}. That's not how we do things around here.", "ouch. I'm sorry about {issue}.", "thanks for the heads up, and I'm sorry about {issue}."],
      noFault: ["thanks for the heads up. That's not a review I like to read.", "thanks for letting us know. I'm on it.", 'I hear you, and I want to sort this out.'],
      body: ['{standard}', "{standard} That's how it should've gone.", 'Folks around here know we take this stuff seriously. {standard}'],
      next: ["Let me {nextStep}. Just {contact}.", "I'd like to {nextStep}. Give me a shot: {contact}.", "Let's sort it out, neighbor to neighbor. I'd like to {nextStep}, so please {contact}."],
    },
    mixed: {
      open: ['thanks for keeping it real. Happy to hear that {praise}.', "appreciate the honest take. Glad that {praise}.", "thanks for the write-up. It's great that {praise}."],
      body: ['Sorry about {issue}, though. {standard}', "My bad on {issue}. {standard}", "We've got to do better on the rest, and I'm sorry about {issue}. {standard}"],
      next: ["We'd like to {nextStep}. Just {softContact}.", "Let us {nextStep}. You can {softContact}.", "Next up, we'll {nextStep}. Got more to say? Please {softContact}."],
    },
    positive: {
      open: ['this is awesome, thank you!', 'you just made our week!', 'thanks a ton for this!'],
      body: ['So glad that {praise}.', 'Love hearing that {praise}.', "We're stoked that {praise}."],
      niggle: ['And yep, we hear you on {issue}.', "We're working on {issue}, promise.", 'Good call on {issue}, too.'],
      credit: ['Showing this to {credit} right now.', 'High five to {credit}.', 'Passing this along to {credit} today.'],
    },
    safe: {
      negativeOpen: ["thanks for the heads up. Privacy rules mean I can't get into anyone's care on here, but I read every word.", "I'm sorry to see this. I can't talk details online because of privacy rules.", "I hear you. We have to keep personal stuff off the internet, so let's talk directly."],
      negativeNext: ["I'd like to help sort this out. Just {contact}.", 'Give me a shot at this: {contact}.', "Let's talk, neighbor to neighbor. Please {contact}."],
      mixedOpen: ['thanks for keeping it real.', 'appreciate the honest take.', 'thanks for the write-up.'],
      positiveOpen: ['this is awesome, thank you!', 'you just made our week!', 'thanks a ton for this!'],
      positiveClose: ['The whole crew is going to love this.', 'This is going on the fridge in the break room.', 'High fives all around over here.'],
    },
    invite: ['See you around soon!', "Swing by any time, we'll save you a spot.", 'Catch you next time!'],
  },
};

const LOCAL_LINE: Record<Band, Options> = {
  positive: ['Thank you for supporting a local business.', 'It means a lot that you chose a local business.', 'Local businesses run on people like you.'],
  mixed: ['Thank you for supporting a local business.', 'It means a lot that you chose a local business.', 'Thank you for backing a local business and helping us get better.'],
  negative: [
    'Thank you for giving a local business the chance to make this right.',
    'We are a local business, and our name means everything to us.',
    'Thank you for choosing a local business. We want to earn that back.',
  ],
};

const band = (rating: number): Band => (rating <= 2 ? 'negative' : rating === 3 ? 'mixed' : 'positive');

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Linda H." gives "Linda". Handles and bare initials give null. */
export function firstName(author: string): string | null {
  const first = author.trim().split(/\s+/)[0] ?? '';
  return /^\p{L}[\p{Ll}'’-]+$/u.test(first) ? first : null;
}

function contactPhrase(settings: BusinessSettings, preferPhone: boolean): string {
  const { phone, email } = settings;
  if (preferPhone && phone.trim()) return `call me directly at ${phone.trim()}`;
  if (email.trim()) return `email me at ${email.trim()}`;
  return 'get in touch with me directly';
}

interface Sentence {
  text: string;
  /** Can be dropped to meet a word limit. */
  optional?: boolean;
}

function bodySentences(req: ReplyRequest, fx: RuleEffects): Sentence[] {
  const { review, tone, variant } = req;
  const { context } = review;
  const voice = VOICES[tone];
  // Offsetting each slot keeps nine drafts distinct before anything repeats.
  const pick = (options: Options, offset = 0) => options[(variant + offset * Math.floor(variant / 3)) % 3];
  const kind = band(review.rating);

  if (context.mistaken) {
    return [{ text: 'thank you for the note.' }, { text: context.mistaken }, { text: 'If we have this wrong, please {softContact}.' }];
  }

  if (fx.privacySafe) {
    const safe = context.privacySafe;
    if (kind === 'positive') {
      return [{ text: pick(voice.safe.positiveOpen) }, { text: safe?.praise ?? '' }, { text: pick(voice.safe.positiveClose, 1), optional: true }];
    }
    if (kind === 'mixed') {
      return [{ text: pick(voice.safe.mixedOpen) }, { text: safe?.praise ?? '' }, { text: safe?.standard ?? '' }, { text: pick(voice.safe.negativeNext, 1).replace(/\{(c)ontact\}/gi, (m) => (m === '{Contact}' ? '{SoftContact}' : '{softContact}')) }];
    }
    return [{ text: pick(voice.safe.negativeOpen) }, { text: safe?.standard ?? '' }, { text: pick(voice.safe.negativeNext, 1) }];
  }

  if (kind === 'negative') {
    return [
      { text: pick(fx.noFault || !context.issue ? voice.negative.noFault : voice.negative.open) },
      { text: context.standard ? (fx.noFault ? '{standard}' : pick(voice.negative.body, 1)) : '' },
      { text: context.nextStep ? pick(voice.negative.next, 2) : 'Please {contact}.' },
    ];
  }
  if (kind === 'mixed') {
    return [
      { text: context.praise?.length ? pick(voice.mixed.open) : pick(voice.safe.mixedOpen) },
      { text: context.issue ? (fx.noFault ? 'I hear you on {issue}. {standard}' : pick(voice.mixed.body, 1)) : '' },
      { text: context.nextStep ? pick(voice.mixed.next, 2) : 'Please {softContact}.' },
    ];
  }
  return [
    { text: pick(voice.positive.open) },
    { text: context.praise?.length ? pick(voice.positive.body, 1) : '' },
    { text: context.issue ? pick(voice.positive.niggle, 1) : '' },
    { text: context.credit ? pick(voice.positive.credit, 2) : '', optional: true },
  ];
}

export function buildReply(req: ReplyRequest): string {
  const { review, settings, tone, variant } = req;
  const { context } = review;
  const fx = ruleEffects(settings.rules);
  const voice = VOICES[tone];
  const kind = band(review.rating);
  const name = firstName(review.author);

  const contact = contactPhrase(settings, fx.phoneOnNegative && kind === 'negative');
  const softContact = contactPhrase(settings, false);
  const fill = (template: string) =>
    template
      .replaceAll('{issue}', context.issue ?? '')
      .replaceAll('{standard}', context.standard ?? '')
      .replaceAll('{nextStep}', context.nextStep ?? '')
      .replaceAll('{praise}', (context.praise ?? []).join(', and that '))
      .replaceAll('{credit}', context.credit ?? 'the team')
      .replaceAll('{contact}', contact)
      .replaceAll('{Contact}', capitalize(contact))
      .replaceAll('{softContact}', softContact)
      .replaceAll('{SoftContact}', capitalize(softContact))
      .trim();

  const sentences = bodySentences(req, fx).map((s) => ({ ...s, text: fill(s.text) }));

  const extras: Sentence[] = [];
  if (!context.mistaken) {
    if (fx.inviteBack && kind !== 'negative' && !fx.privacySafe) extras.push({ text: voice.invite[variant % 3], optional: true });
    if (fx.thankLocal) extras.push({ text: LOCAL_LINE[kind][variant % 3] });
  }
  for (const phrase of fx.required) extras.push({ text: /[.!?]$/.test(phrase) ? phrase : `${phrase}.` });

  // The next-step sentence reads better as its own paragraph on complaints.
  const splitAt = kind === 'positive' || context.mistaken ? sentences.length : sentences.length - 1;
  let first = sentences.slice(0, splitAt);
  let second = [...sentences.slice(splitAt), ...extras];

  const greeting = name ? voice.greet.replace('{name}', name) : voice.greetNoName;
  const signOff = [
    settings.ownerName.trim(),
    [settings.ownerTitle.trim(), settings.businessName.trim()].filter(Boolean).join(', '),
  ]
    .filter(Boolean)
    .join('\n');

  const assemble = () => {
    const lines = first.map((s) => s.text).filter(Boolean);
    // Tones that greet inline ("Brian, you're right") start in lower case.
    // Professional and warm put the greeting on its own line.
    const inline = tone === 'direct' || tone === 'casual';
    const opening = lines.join(' ');
    const lead = inline && !(voice.greetNoName === greeting && /^I\b/.test(opening)) ? `${greeting} ${opening}` : `${greeting}\n\n${capitalize(opening)}`;
    return [lead, second.map((s) => s.text).filter(Boolean).join(' '), signOff].filter(Boolean).join('\n\n');
  };

  let text = assemble();
  if (fx.maxWords !== null) {
    while (countWords(text) > fx.maxWords && (first.some((s) => s.optional) || second.some((s) => s.optional))) {
      if (second.some((s) => s.optional)) second = second.filter((s) => !s.optional);
      else first = first.filter((s) => !s.optional);
      text = assemble();
    }
  }
  if (fx.noExclamation) text = text.replaceAll('!', '.');
  return text;
}
