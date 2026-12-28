const constants = {
  EVENT_TYPES_NAMES: {
    training: 'Training Event',
    nwm: 'Network Meeting',
    conference: 'Conference',
    cultural: 'Cultural Event',
    thematic: 'Thematic Event'
  },
  STATUTORY_TYPES_NAMES: {
    agora: 'Agora',
    spm: 'SPM',
    epm: 'EPM'
  },
  SUMMERUNIVERSITY_TYPES_NAMES: {
    regular: 'Regular SU',
    pilot: 'Pilot SU'
  },
  SUMMERUNIVERSITY_THEMES_NAMES: {
    arts_creativity: 'Arts and Creativity',
    sustainability: 'Sustainability',
    local_culture: 'Local Culture',
    mental_health: 'Mental Health and Well-being',
    active_participation: 'Active Participation and Civic Engagement',
    social_equity: 'Social Equity',
    intercultural_dialogue: 'Intercultural Dialogue',
    technology_digital_skills: 'Technology and Digital Skills',
    personal_development: 'Personal Development',
    healthy_lifestyle: 'Healthy Lifestyle',
    leisure_sports_outdoor: 'Leisure, Sports and Outdoor Activities',
    other: 'Other (explain it in the theme)',
    sports: 'Sports',
    leisure: 'Leisure',
    political_activism: 'Political Activism',
    volunteering: 'Volunteering'
  },
  // Categories of earlier years: shown for the SUs that have them, not offered to others.
  SUMMERUNIVERSITY_RETIRED_THEMES: ['sports', 'leisure', 'political_activism', 'volunteering'],
  // The guidelines booklet for organisers; SUCT publishes a new one every season.
  SUMMERUNIVERSITY_BOOKLET_URL: 'https://drive.google.com/file/d/1SRPgy9FaqoT0RO60IeDzV-xOnAvkh71g',
  // The highest participation fee, in euros per night. SUCT can grant exceptions.
  SUMMERUNIVERSITY_MAX_FEE_PER_NIGHT: 20,
  SUMMERUNIVERSITY_ROLES: {
    main_coordinator: 'Main organiser',
    content_manager: 'Content manager',
    treasurer: 'Treasurer',
    incoming_responsible: 'Incoming responsible',
    general_organizer: 'General organiser'
  },
  SUMMERUNIVERSITY_PAX_CONFIRMATIONS: {
    no_confirmation: 'No confirmation needed',
    payment: 'Payment',
    ticket: 'Copy of ticket',
    payment_or_ticket: 'Payment OR copy of ticket',
    payment_and_ticket: 'Payment AND copy of ticket'
  },
  SUMMERUNIVERSITY_COURSE_LEVELS: {
    beginner: 'Beginner',
    intermediate: 'Intermediate',
    advanced: 'Advanced'
  },
  SUMMERUNIVERSITY_APPLICATION_STATUS_NAMES: {
    open: 'Open',
    closed: 'Closed'
  }
}

export default constants
