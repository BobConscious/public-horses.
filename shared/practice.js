export const arrivalWindowMs = 10 * 60 * 1000;
export const releaseWindowMs = 24 * 60 * 60 * 1000;

export const practiceQualities = {
  generosity: {
    label: 'Generosity',
    reflection: 'Recall who made it possible for you to give your time or care. Give thanks for one moment when your help met a need.',
    source: 'Bhagavad Gita 17.20',
    url: 'https://www.bhagavadgita.org.in/Chapters/17/20',
  },
  patience: {
    label: 'Patience',
    reflection: 'Recall a moment that needed more time or care than you expected. Give thanks for one person or small thing that helped you stay with it.',
    source: 'Bhagavad Gita 2.14',
    url: 'https://www.bhagavadgita.org.in/Chapters/2/14',
  },
  steadiness: {
    label: 'Steadiness',
    reflection: 'Remember one small task you stayed with, and what helped you return to it. Give thanks for the care you brought as the day unfolded.',
    source: 'Bhagavad Gita 2.48',
    url: 'https://www.bhagavadgita.org.in/Chapters/2/48',
  },
  'non-harm': {
    label: 'Non-Harm',
    reflection: 'Recall a moment when you made the work gentler for someone, including yourself. Give thanks for what helped you pause and choose care.',
    source: 'Yoga Sūtra 2.30',
    url: 'https://www.theessentialway.org/yoga-sutras/2-30/',
  },
};

export const shiftPracticeAudio = {
  arrival: {
    title: '60-second arrival breath',
    url: '/practice/arrival-breath.mp3',
    seconds: 60,
    lines: [
      [0, 'Once you’re parked, take a moment before you go in.'],
      [10, 'Feel where your feet or your seat make contact. Let one breath come and go at its own pace.'],
      [27, 'Notice what steadies you. Take the time you need for one more breath.'],
      [44, 'Choose one small way to be useful today. Take that intention with you when you meet your greeter.'],
    ],
  },
  release: {
    title: '30-second release',
    url: '/practice/clean-release.mp3',
    seconds: 30,
    lines: [
      [0, 'Take one breath. Notice what you gave, and let go of how it turned out.'],
      [15, 'Thank someone in your mind who made the work possible.'],
      [24, 'Let the day settle.'],
    ],
  },
};

export const invitationKinds = {
  circle: 'Practice circle',
  cohort: 'Meditation cohort',
  training: 'Train-the-trainer',
};
