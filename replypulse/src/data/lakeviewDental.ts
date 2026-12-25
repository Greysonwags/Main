import type { BusinessProfile } from '../types';

/**
 * Fictional business and reviews, for demo use only.
 *
 * Healthcare replies are different: a public reply that confirms someone is a
 * patient can be a HIPAA violation. HHS settled with two dental practices over
 * review replies (Elite Dental Associates, 2019; New Vision Dental, 2022).
 * The first voice rule below switches the engine to privacy-safe wording.
 */
export const lakeviewDental: BusinessProfile = {
  id: 'lakeview',
  vertical: 'clinic',
  category: 'Dental clinic',
  staff: ['Dr. Patel', 'Dr. Reyes', 'Monica', 'Jess'],
  services: ['cleaning', 'crown', 'root canal', 'Invisalign', 'whitening', 'emergency visit', 'filling'],
  previousPeriod: { rating: 3.6, responseHours: 58 },
  leadActions: {
    recovery: [
      { id: 'reply', label: 'Post a public reply' },
      { id: 'call', label: 'Office manager calls privately' },
      { id: 'fix', label: 'Agree on a next step offline' },
      { id: 'confirm', label: 'Confirm the concern is settled' },
    ],
    referral: [
      { id: 'reply', label: 'Post a thank-you reply' },
      { id: 'consent', label: 'Get written consent to quote' },
      { id: 'referral', label: 'Share the refer-a-friend card' },
      { id: 'repeat', label: 'Check the next visit is booked' },
    ],
  },
  settings: {
    businessName: 'Lakeview Family Dental',
    ownerName: 'Dr. Anita Patel',
    ownerTitle: 'Practice owner',
    phone: '(312) 555-0172',
    email: 'care@lakeviewdental.example',
    defaultTone: 'professional',
    rules: [
      { id: 'privacy', text: 'Protect patient privacy: never confirm someone is a patient', enabled: true },
      { id: 'phone', text: 'Always include a phone number for 1–2 star reviews', enabled: true },
      { id: 'refund', text: 'Never discuss refunds or billing amounts publicly', enabled: true },
      { id: 'exclaim', text: 'No exclamation marks', enabled: false },
    ],
    autoReplyFiveStar: true,
    customerValue: 1200,
    winBackRate: 30,
    referralRate: 15,
  },
  reviews: [
    {
      id: 'lake-1',
      author: 'Megan S.',
      platform: 'google',
      rating: 1,
      hoursAgo: 2,
      text: 'Waited 50 minutes past my appointment time with a five year old, then got hit with a bill for something I was told insurance covered. The front desk shrugged and told me to call my insurance. Not going back.',
      context: {
        issue: 'the 50-minute wait with your little one, the surprise bill, and how the front desk handled it',
        standard: 'You should be seen close to your appointment time, and you should know what insurance will cover before any work starts.',
        nextStep: 'go through that bill line by line with you and sort out the insurance side ourselves',
        privacySafe: {
          standard: 'We aim to run on time, explain costs before any work begins, and have our front desk help with insurance questions rather than pass them along.',
        },
      },
    },
    {
      id: 'lake-2',
      author: 'Carlos V.',
      platform: 'google',
      rating: 5,
      hoursAgo: 6,
      text: 'I have been terrified of dentists since I was a kid. Dr. Reyes explained every single step of my root canal before she did it and stopped whenever I raised my hand. Honestly painless. I actually booked my next cleaning.',
      context: {
        praise: [
          'Dr. Reyes explained every step and stopped whenever you raised your hand',
          'you felt comfortable enough to book again',
        ],
        credit: 'Dr. Reyes',
        privacySafe: {
          praise: 'Explaining each step and going at a comfortable pace is how our whole team tries to work, especially for anyone who feels nervous about the dentist.',
        },
      },
    },
    {
      id: 'lake-3',
      author: 'Hannah B.',
      platform: 'yelp',
      rating: 3,
      hoursAgo: 11,
      text: 'Jess did a wonderful cleaning, super gentle. But it took me three weeks and four phone calls to get an appointment and nobody ever picks up at lunch.',
      context: {
        praise: ['Jess was gentle with your cleaning'],
        issue: 'the three weeks and four phone calls it took to get in, and the phones going unanswered at lunch',
        standard: 'Getting an appointment should take one call, at any hour we are open.',
        nextStep: 'fix the lunchtime phone gap and make booking simpler for you',
        privacySafe: {
          praise: 'Gentle care is something our hygiene team works hard at.',
          standard: 'Reaching us should take one phone call, and we are changing how we cover the phones over lunch.',
        },
      },
    },
    {
      id: 'lake-4',
      author: 'Robert L.',
      platform: 'yelp',
      rating: 2,
      hoursAgo: 17,
      text: 'My crown came loose twice in a month. They did fix it both times without charging me, but I had to take off work for each visit. I shouldn\'t have to come in three times for one tooth.',
      context: {
        issue: 'a crown that came loose twice and the time off work it cost you',
        standard: 'A crown should be fitted once and stay put.',
        nextStep: 'have Dr. Reyes review what happened with you and settle it for good',
        privacySafe: {
          standard: 'We want dental work to last and to respect the time people take away from their jobs to be here.',
        },
      },
    },
    {
      id: 'lake-5',
      author: 'Denise W.',
      platform: 'facebook',
      rating: 5,
      hoursAgo: 96,
      text: 'All three of my kids go here and none of them complain about it, which is a miracle. Monica at the front desk remembers every one of their names.',
      reply: {
        text: 'Thank you, Denise. Making families feel welcome matters to everyone at our front desk, and we will pass your kind words along.\n\nDr. Anita Patel\nPractice owner, Lakeview Family Dental',
        afterHours: 41,
      },
      context: {
        praise: ['Monica remembers every one of your kids by name', 'all three of them are happy to come in'],
        credit: 'Monica',
        privacySafe: { praise: 'Making families feel welcome, and remembering names, matters to everyone at our front desk.' },
      },
    },
    {
      id: 'lake-6',
      author: 'Paul G.',
      platform: 'google',
      rating: 5,
      hoursAgo: 150,
      text: 'Cracked a molar on a Saturday and Dr. Patel opened up for an emergency visit. Who does that anymore? Incredible practice.',
      reply: {
        text: 'Thank you for the kind words, Paul. Dental emergencies rarely keep office hours, so we do our best to be reachable on weekends.\n\nDr. Anita Patel\nPractice owner, Lakeview Family Dental',
        afterHours: 36,
      },
      context: {
        praise: ['a Saturday opening made the difference for you'],
        credit: 'the team',
        privacySafe: { praise: 'Dental emergencies rarely keep office hours, so we do our best to be reachable on weekends.' },
      },
    },
    {
      id: 'lake-7',
      author: 'Yuki A.',
      platform: 'google',
      rating: 4,
      hoursAgo: 215,
      text: 'Modern office, on time, and they explained my Invisalign options without any pressure. Parking is tricky.',
      reply: {
        text: 'Thank you, Yuki. We try to lay out options clearly and leave the decision to you. On parking, the garage on Lake Street is usually the easiest choice.\n\nDr. Anita Patel\nPractice owner, Lakeview Family Dental',
        afterHours: 52,
      },
      context: {
        praise: ['we laid out your options without any pressure'],
        issue: 'the parking',
        credit: 'the team',
        privacySafe: { praise: 'Laying out options clearly, with no pressure, is how we think every dental office should work.' },
      },
    },
    {
      id: 'lake-8',
      author: 'Ivan P.',
      platform: 'facebook',
      rating: 2,
      hoursAgo: 240,
      text: 'Hygienist was rushed and I left with sore gums. Felt like they were trying to squeeze in too many people that day.',
      reply: {
        text: 'Ivan, thank you for telling us. We never want anyone to feel rushed. Privacy rules limit what we can say here, so please call me at (312) 555-0172 and I will look into this personally.\n\nDr. Anita Patel\nPractice owner, Lakeview Family Dental',
        afterHours: 47,
      },
      context: {
        issue: 'feeling rushed and leaving with sore gums',
        standard: 'Nobody should feel like one more person squeezed into the day.',
        nextStep: 'hear exactly what happened and make sure your next visit gets the time it needs',
        privacySafe: { standard: 'Nobody should ever feel rushed in our office.' },
      },
    },
    {
      id: 'lake-9',
      author: 'SmileDeals4U',
      platform: 'facebook',
      rating: 1,
      hoursAgo: 52,
      text: 'Do not go here!!! Get your whitening for $49 at our new location instead, link in bio.',
      status: 'flagged',
      flagReason: 'Spam: advertising for another business',
      context: {
        mistaken: 'This looks like an advertisement rather than a review, so we have reported it.',
      },
    },
  ],
  incoming: {
    positive: [
      {
        id: 'lake-in-p1',
        author: 'Olivia M.',
        platform: 'google',
        rating: 5,
        hoursAgo: 0,
        text: 'Jess is the best hygienist I have ever had. My cleaning was quick, gentle, and she talked me through what to do about my gums.',
        context: {
          praise: ['Jess made your cleaning quick and gentle', 'you left knowing what to do next'],
          credit: 'Jess',
          privacySafe: { praise: 'Gentle care and clear advice are what our hygiene team works toward every day.' },
        },
      },
      {
        id: 'lake-in-p2',
        author: 'Terrence J.',
        platform: 'yelp',
        rating: 5,
        hoursAgo: 0,
        text: 'Monica sorted out my insurance in five minutes flat and Dr. Reyes had my filling done before my parking ran out.',
        context: {
          praise: ['Monica sorted the insurance in five minutes', 'Dr. Reyes had you back out the door so quickly'],
          credit: 'Monica and Dr. Reyes',
          privacySafe: { praise: 'Keeping insurance simple and running on time are two things our team takes real pride in.' },
        },
      },
    ],
    negative: [
      {
        id: 'lake-in-n1',
        author: 'Alicia F.',
        platform: 'google',
        rating: 1,
        hoursAgo: 0,
        text: 'They cancelled my appointment the morning of, for the second time, by text. The next opening was five weeks out. I am in pain now, not in five weeks.',
        context: {
          issue: 'two same-day cancellations while you were in pain',
          standard: 'Anyone in pain should be seen first, not sent to the back of a five-week line.',
          nextStep: 'find you a time this week',
          privacySafe: {
            standard: 'We keep time open every day for anyone in pain, and we never want a schedule change to leave someone without care.',
          },
        },
      },
      {
        id: 'lake-in-n2',
        author: 'Greg N.',
        platform: 'facebook',
        rating: 2,
        hoursAgo: 0,
        text: 'Felt like I got a sales pitch for whitening and Invisalign the whole time I was in the chair. I came for a filling.',
        context: {
          issue: 'a visit for one filling that felt like a sales pitch',
          standard: 'You should hear about the work you came for, and anything else only if you ask.',
          nextStep: 'hear more about how that conversation went',
          privacySafe: { standard: 'We believe people should get clear answers from a dentist, not a sales pitch.' },
        },
      },
    ],
  },
  leads: {
    'lake-5': { stage: 'in_progress', done: { reply: true, referral: true }, note: '' },
    'lake-6': { stage: 'won', done: { reply: true, consent: true, referral: true, repeat: true }, note: 'Two coworkers booked new-patient exams' },
    'lake-8': { stage: 'in_progress', done: { reply: true }, note: 'Left a voicemail Monday' },
  },
};
