import type {
  DirectionZone,
  ProximityBand,
  SupportedLanguage,
} from '../types/smartAssist.ts';

export interface LanguageOption {
  code: SupportedLanguage;
  label: string;
  native: string;
  shortLabel: string;
  switchedAnnouncement: string;
  voiceSampleText: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    code: 'en-IN',
    label: 'English',
    native: 'English',
    shortLabel: 'EN',
    switchedAnnouncement: 'Language switched to English. Listening and speaking in English.',
    voiceSampleText: 'Hello, Smart Assist is ready to guide you and listen to your voice commands in English.',
  },
  {
    code: 'hi-IN',
    label: 'Hindi',
    native: 'हिंदी',
    shortLabel: 'हिं',
    switchedAnnouncement: 'भाषा हिंदी में बदल गई है। अब मैं हिंदी में सुनूँगा और बोलूँगा।',
    voiceSampleText: 'नमस्ते, स्मार्ट असिस्ट हिंदी में मार्गदर्शन करने और आपके आदेश सुनने के लिए तैयार है।',
  },
  {
    code: 'mr-IN',
    label: 'Marathi',
    native: 'मराठी',
    shortLabel: 'मरा',
    switchedAnnouncement: 'भाषा मराठीमध्ये बदलली आहे. आता मी मराठीत ऐकेन आणि बोलेन.',
    voiceSampleText: 'नमस्कार, स्मार्ट असिस्ट मराठीत मार्गदर्शन करण्यासाठी आणि तुमचे आदेश ऐकण्यासाठी तयार आहे.',
  },
  {
    code: 'ta-IN',
    label: 'Tamil',
    native: 'தமிழ்',
    shortLabel: 'தமி',
    switchedAnnouncement: 'மொழி தமிழுக்கு மாற்றப்பட்டது. இப்போது தமிழில் கேட்டுப் பேசுவேன்.',
    voiceSampleText: 'வணக்கம், ஸ்மார்ட் அசிஸ்ட் தமிழில் வழிகாட்டவும் உங்கள் கட்டளைகளைக் கேட்கவும் தயாராக உள்ளது.',
  },
  {
    code: 'te-IN',
    label: 'Telugu',
    native: 'తెలుగు',
    shortLabel: 'తెలు',
    switchedAnnouncement: 'భాష తెలుగులోకి మార్చబడింది. ఇప్పుడు తెలుగులో విని మాట్లాడుతాను.',
    voiceSampleText: 'నమస్కారం, స్మార్ట్ అసిస్ట్ తెలుగులో మార్గదర్శనం చేయడానికి మరియు మీ ఆదేశాలు వినడానికి సిద్ధంగా ఉంది.',
  },
  {
    code: 'kn-IN',
    label: 'Kannada',
    native: 'ಕನ್ನಡ',
    shortLabel: 'ಕನ್ನ',
    switchedAnnouncement: 'ಭಾಷೆಯನ್ನು ಕನ್ನಡಕ್ಕೆ ಬದಲಾಯಿಸಲಾಗಿದೆ. ಈಗ ಕನ್ನಡದಲ್ಲಿ ಕೇಳಿ ಮಾತನಾಡುತ್ತೇನೆ.',
    voiceSampleText: 'ನಮಸ್ಕಾರ, ಸ್ಮಾರ್ಟ್ ಅಸಿಸ್ಟ್ ಕನ್ನಡದಲ್ಲಿ ಮಾರ್ಗದರ್ಶನ ನೀಡಲು ಮತ್ತು ನಿಮ್ಮ ಆಜ್ಞೆಗಳನ್ನು ಕೇಳಲು ಸಿದ್ಧವಾಗಿದೆ.',
  },
  {
    code: 'gu-IN',
    label: 'Gujarati',
    native: 'ગુજરાતી',
    shortLabel: 'ગુજ',
    switchedAnnouncement: 'ભાષા ગુજરાતીમાં બદલાઈ ગઈ છે. હવે હું ગુજરાતીમાં સાંભળીશ અને બોલીશ.',
    voiceSampleText: 'નમસ્તે, સ્માર્ટ અસિસ્ટ ગુજરાતીમાં માર્ગદર્શન આપવા અને તમારા આદેશો સાંભળવા માટે તૈયાર છે.',
  },
  {
    code: 'bn-IN',
    label: 'Bengali',
    native: 'বাংলা',
    shortLabel: 'বাং',
    switchedAnnouncement: 'ভাষা বাংলায় পরিবর্তন করা হয়েছে। এখন আমি বাংলায় শুনব এবং বলব।',
    voiceSampleText: 'নমস্কার, স্মার্ট অ্যাসিস্ট বাংলায় পথ দেখাতে এবং আপনার নির্দেশ শুনতে প্রস্তুত।',
  },
  {
    code: 'ml-IN',
    label: 'Malayalam',
    native: 'മലയാളം',
    shortLabel: 'മല',
    switchedAnnouncement: 'ഭാഷ മലയാളത്തിലേക്ക് മാറ്റി. ഇനി മലയാളത്തിൽ കേൾക്കുകയും സംസാരിക്കുകയും ചെയ്യും.',
    voiceSampleText: 'നമസ്കാരം, സ്മാർട്ട് അസിസ്റ്റ് മലയാളത്തിൽ വഴികാട്ടാനും നിങ്ങളുടെ നിർദ്ദേശങ്ങൾ കേൾക്കാനും തയ്യാറാണ്.',
  },
  {
    code: 'pa-IN',
    label: 'Punjabi',
    native: 'ਪੰਜਾਬੀ',
    shortLabel: 'ਪੰ',
    switchedAnnouncement: 'ਭਾਸ਼ਾ ਪੰਜਾਬੀ ਵਿੱਚ ਬਦਲ ਗਈ ਹੈ। ਹੁਣ ਮੈਂ ਪੰਜਾਬੀ ਵਿੱਚ ਸੁਣਾਂਗਾ ਅਤੇ ਬੋਲਾਂਗਾ।',
    voiceSampleText: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਸਮਾਰਟ ਅਸਿਸਟ ਪੰਜਾਬੀ ਵਿੱਚ ਮਾਰਗਦਰਸ਼ਨ ਕਰਨ ਅਤੇ ਤੁਹਾਡੇ ਹੁਕਮ ਸੁਣਨ ਲਈ ਤਿਆਰ ਹੈ।',
  },
  {
    code: 'ur-IN',
    label: 'Urdu',
    native: 'اردو',
    shortLabel: 'اردو',
    switchedAnnouncement: 'زبان اردو میں تبدیل ہو گئی ہے۔ اب میں اردو میں سنوں گا اور بولوں گا۔',
    voiceSampleText: 'السلام علیکم، اسمارٹ اسسٹ اردو میں رہنمائی کرنے اور آپ کے احکامات سننے کے لیے تیار ہے۔',
  },
  {
    code: 'es-ES',
    label: 'Spanish',
    native: 'Español',
    shortLabel: 'ES',
    switchedAnnouncement: 'Idioma cambiado a español. Escuchando y hablando en español.',
    voiceSampleText: 'Hola, Smart Assist está listo para guiarte y escuchar tus comandos de voz en español.',
  },
  {
    code: 'fr-FR',
    label: 'French',
    native: 'Français',
    shortLabel: 'FR',
    switchedAnnouncement: 'Langue changée en français. Écoute et parole en français.',
    voiceSampleText: 'Bonjour, Smart Assist est prêt à vous guider et écouter vos commandes vocales en français.',
  },
  {
    code: 'de-DE',
    label: 'German',
    native: 'Deutsch',
    shortLabel: 'DE',
    switchedAnnouncement: 'Sprache auf Deutsch umgestellt. Ich höre und spreche jetzt auf Deutsch.',
    voiceSampleText: 'Hallo, Smart Assist ist bereit, dich auf Deutsch zu führen und deine Sprachbefehle zu hören.',
  },
  {
    code: 'ar-SA',
    label: 'Arabic',
    native: 'العربية',
    shortLabel: 'عربي',
    switchedAnnouncement: 'تم تغيير اللغة إلى العربية. سأستمع وأتحدث الآن باللغة العربية.',
    voiceSampleText: 'مرحباً، المساعد الذكي جاهز لإرشادك والاستماع إلى أوامرك الصوتية باللغة العربية.',
  },
];

export const SUPPORTED_LANGUAGE_CODES: SupportedLanguage[] = LANGUAGE_OPTIONS.map(
  (o) => o.code,
);

export function getLanguageOption(lang: SupportedLanguage): LanguageOption {
  return LANGUAGE_OPTIONS.find((o) => o.code === lang) ?? LANGUAGE_OPTIONS[0];
}

export function detectBrowserLanguage(): SupportedLanguage {
  if (typeof navigator === 'undefined') return 'en-IN';
  const candidates = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
  ].filter(Boolean);

  for (const raw of candidates) {
    const lower = raw.toLowerCase();
    if (lower.startsWith('hi')) return 'hi-IN';
    if (lower.startsWith('mr')) return 'mr-IN';
    if (lower.startsWith('ta')) return 'ta-IN';
    if (lower.startsWith('te')) return 'te-IN';
    if (lower.startsWith('kn')) return 'kn-IN';
    if (lower.startsWith('gu')) return 'gu-IN';
    if (lower.startsWith('bn')) return 'bn-IN';
    if (lower.startsWith('ml')) return 'ml-IN';
    if (lower.startsWith('pa')) return 'pa-IN';
    if (lower.startsWith('ur')) return 'ur-IN';
    if (lower.startsWith('es')) return 'es-ES';
    if (lower.startsWith('fr')) return 'fr-FR';
    if (lower.startsWith('de')) return 'de-DE';
    if (lower.startsWith('ar')) return 'ar-SA';
    if (lower.startsWith('en')) return 'en-IN';
  }
  return 'en-IN';
}

export interface UiTranslations {
  navVision: string;
  navNavigation: string;
  navSafety: string;
  navHistory: string;
  navSettings: string;
  signIn: string;
  signOut: string;
  speakCommand: string;
  listening: string;
  handsFree: string;
  handsFreeOn: string;
  commandPlaceholder: string;
  sos: string;
  helpHint: string;
  hearing: string;
  languageLabel: string;
  autoDetectLanguage: string;

  // WebcamStage
  startSmartAssist: string;
  startAssist: string;
  stopAssist: string;
  voiceOn: string;
  voiceOff: string;
  precisionScan: string;
  scanning: string;
  describeScene: string;
  analyzing: string;
  readText: string;
  reading: string;
  medicine: string;
  currency: string;
  counting: string;
  voiceCommand: string;
  repeatLast: string;
  testPhoto: string;
  analyzePhoto: string;
  cameraStandby: string;
  webcamUnavailable: string;
  cameraStandbyDesc: string;
  returnToWebcam: string;
  photoAnalysis: string;
  loadingDetector: string;
  edgeLocal: string;
  hybridMode: string;
  objectsSingular: string;
  objectsPlural: string;
  refiningBoxes: string;
  movingCloser: string;

  // Live Vision Panels
  scenePanelTitle: string;
  scenePanelEmpty: string;
  liveTrackedObjects: string;
  activeCount: string;
  recentVoiceAlerts: string;
  loggedCount: string;
  colObject: string;
  colZone: string;
  colProximity: string;
  colConf: string;
  noDetectionsScanning: string;
  noDetectionsIdle: string;
  noAlertsYet: string;
  pathway: string;
  identifiedHazards: string;
  visiblePeople: string;
  recognizedText: string;
  medicineTitle: string;
  currencyTitle: string;
  expiry: string;
  dosage: string;
  total: string;
  walkingTo: string;
  openRoute: string;
  nextLabel: string;
  footerDisclaimer: string;

  // Settings & History
  voiceLanguageTitle: string;
  voiceLanguageDesc: string;
  selectLanguageLabel: string;
  lightMode: string;
  darkMode: string;
  speechRate: string;
  voiceVolume: string;
  savedHomeLabel: string;
  saveHomeBtn: string;
  saving: string;
  aiRouterTitle: string;
  voiceCommandRef: string;
  keyboardShortcuts: string;
  safetyNotice: string;
  historyTitle: string;
  signInHistoryTitle: string;
  signInGoogle: string;
  refresh: string;
  clearAll: string;
  tabDetections: string;
  tabAlerts: string;
  tabNavigation: string;

  // Spoken system messages
  msgStarted: string;
  msgDetectionActive: string;
  msgStopped: string;
  msgAlreadyRunning: string;
  msgCameraNotActive: string;
  msgNoPrevious: string;
  msgVoiceOn: string;
  msgVoiceMuted: string;
  msgHandsFreeOn: string;
  msgHandsFreeOff: string;
  msgSosDismissed: string;
  msgNavStopped: string;
  msgNoObstacles: string;
  msgPrecisionDetected: string;
  msgFrontPrefix: string;
  msgLeftPrefix: string;
  msgRightPrefix: string;
}

const EN: UiTranslations = {
  navVision: 'Live Vision',
  navNavigation: 'Navigation',
  navSafety: 'Safety & SOS',
  navHistory: 'History',
  navSettings: 'Settings',
  signIn: 'Sign in',
  signOut: 'Sign out',
  speakCommand: 'Speak Command',
  listening: 'Listening',
  handsFree: 'Hands-Free',
  handsFreeOn: 'Hands-Free On',
  commandPlaceholder:
    'Voice control everything: "Describe surroundings", "Identify medicine", "Count currency", "Switch to Hindi", "Emergency SOS"...',
  sos: 'SOS',
  helpHint: 'Say "Help" to hear all voice commands',
  hearing: 'Hearing',
  languageLabel: 'Language',
  autoDetectLanguage: 'Auto-Detect',

  startSmartAssist: 'Start Smart Assist',
  startAssist: 'Start Assist',
  stopAssist: 'Stop Assist',
  voiceOn: 'Voice On',
  voiceOff: 'Voice Off',
  precisionScan: 'Precision Scan',
  scanning: 'Scanning...',
  describeScene: 'Describe Scene',
  analyzing: 'Analyzing...',
  readText: 'Read Text',
  reading: 'Reading...',
  medicine: 'Medicine',
  currency: 'Currency',
  counting: 'Counting...',
  voiceCommand: 'Voice Command',
  repeatLast: 'Repeat Last',
  testPhoto: 'Test Photo',
  analyzePhoto: 'Analyze Photo',
  cameraStandby: 'Camera Standby',
  webcamUnavailable: 'Webcam Unavailable',
  cameraStandbyDesc:
    'Select Start Smart Assist to activate real-time object detection, obstacle alerts, scene narration, and voice guidance.',
  returnToWebcam: 'Return to Webcam',
  photoAnalysis: 'Photo Precision Analysis',
  loadingDetector: 'Loading object detector...',
  edgeLocal: 'Edge Local (Offline-Ready)',
  hybridMode: 'Hybrid Edge + Cloud Precision',
  objectsSingular: 'object',
  objectsPlural: 'objects',
  refiningBoxes: 'Refining boxes...',
  movingCloser: 'Moving closer',

  scenePanelTitle: 'Scene, Text, Medicine & Currency Reader',
  scenePanelEmpty:
    'Use voice commands or buttons to run Describe Scene (D), Read Text (T), Medicine Scan (B), or Currency Counter (C).',
  liveTrackedObjects: 'Live Tracked Objects',
  activeCount: 'active',
  recentVoiceAlerts: 'Recent Voice Alerts',
  loggedCount: 'logged',
  colObject: 'Object',
  colZone: 'Zone',
  colProximity: 'Proximity',
  colConf: 'Conf.',
  noDetectionsScanning:
    'Scanning live camera feed. Detected objects with direction and proximity will appear here.',
  noDetectionsIdle:
    'Say "Start Smart Assist" or analyze a photo to begin real-time object tracking.',
  noAlertsYet:
    'Automatic voice warnings, medicine/currency readings, reminders, and navigation cues appear here as they are spoken.',
  pathway: 'Pathway',
  identifiedHazards: 'Identified Hazards',
  visiblePeople: 'Visible People & Activities',
  recognizedText: 'Recognized Text & Signboards',
  medicineTitle: 'Medicine Recognition',
  currencyTitle: 'Currency Recognition',
  expiry: 'Expiry',
  dosage: 'Dosage / Strength',
  total: 'Total',
  walkingTo: 'Walking to',
  openRoute: 'Open Route',
  nextLabel: 'Next',
  footerDisclaimer:
    'Smart Assist is an assistive prototype and does not replace a white cane, guide dog, human assistance, or professional medical verification.',

  voiceLanguageTitle: 'Voice, Language & Accessibility',
  voiceLanguageDesc:
    'Adapt the entire interface, live object alerts, speech recognition, and AI voice guidance to your preferred language.',
  selectLanguageLabel: 'App & Voice Language',
  lightMode: 'Light Mode',
  darkMode: 'Dark Mode',
  speechRate: 'Speech Rate',
  voiceVolume: 'Voice Volume',
  savedHomeLabel: 'Saved Home Address (for "I want to go home")',
  saveHomeBtn: 'Save Home',
  saving: 'Saving...',
  aiRouterTitle: 'Dynamic AI Router & Privacy Controls',
  voiceCommandRef: 'Complete Voice Command Reference',
  keyboardShortcuts: 'Keyboard Shortcuts',
  safetyNotice: 'Important Safety Notice & Known Limitations',
  historyTitle: 'Activity & Detection History',
  signInHistoryTitle: 'Sign in to View Saved History',
  signInGoogle: 'Sign in with Google',
  refresh: 'Refresh',
  clearAll: 'Clear All',
  tabDetections: 'Detections',
  tabAlerts: 'Voice Alerts',
  tabNavigation: 'Navigation',

  msgStarted: 'Smart Assist started. Loading object detection.',
  msgDetectionActive: 'Object detection is active.',
  msgStopped: 'Smart Assist stopped.',
  msgAlreadyRunning: 'Smart Assist is already running.',
  msgCameraNotActive: 'Camera is not active. Say "Start Smart Assist" or upload a photo first.',
  msgNoPrevious: 'No previous announcement yet.',
  msgVoiceOn: 'Voice guidance enabled.',
  msgVoiceMuted: 'Muting voice output.',
  msgHandsFreeOn: 'Hands-free continuous voice listening is now active. Say any command anytime.',
  msgHandsFreeOff: 'Hands-free continuous voice listening paused.',
  msgSosDismissed: 'Emergency SOS alert dismissed.',
  msgNavStopped: 'Navigation stopped.',
  msgNoObstacles: 'No distinct obstacles or objects detected clearly.',
  msgPrecisionDetected: 'Precision scan detected',
  msgFrontPrefix: 'In front of you',
  msgLeftPrefix: 'On your left',
  msgRightPrefix: 'On your right',
};

const TRANSLATIONS: Record<SupportedLanguage, UiTranslations> = {
  'en-IN': EN,
  'hi-IN': {
    ...EN,
    navVision: 'लाइव विज़न',
    navNavigation: 'नेविगेशन',
    navSafety: 'सुरक्षा और SOS',
    navHistory: 'इतिहास',
    navSettings: 'सेटिंग्स',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
    speakCommand: 'आवाज़ से बोलें',
    listening: 'सुन रहा है',
    handsFree: 'हैंड्स-फ्री',
    handsFreeOn: 'हैंड्स-फ्री चालू',
    commandPlaceholder:
      'बोलें या लिखें: "आसपास बताओ", "दवा पहचानो", "पैसे गिनो", "मराठी बोलो", "इमरजेंसी SOS"...',
    helpHint: 'सभी कमांड सुनने के लिए "Help" बोलें',
    hearing: 'सुन रहा है',
    languageLabel: 'भाषा',
    autoDetectLanguage: 'ऑटो-डिटेक्ट',

    startSmartAssist: 'स्मार्ट असिस्ट शुरू करें',
    startAssist: 'शुरू करें',
    stopAssist: 'रोकें',
    voiceOn: 'आवाज़ चालू',
    voiceOff: 'आवाज़ बंद',
    precisionScan: 'सटीक स्कैन',
    scanning: 'स्कैन हो रहा है...',
    describeScene: 'दृश्य बताएं',
    analyzing: 'विश्लेषण...',
    readText: 'लिखावट पढ़ें',
    reading: 'पढ़ रहा है...',
    medicine: 'दवा पहचान',
    currency: 'मुद्रा गिनती',
    counting: 'गिन रहा है...',
    voiceCommand: 'वॉइस कमांड',
    repeatLast: 'फिर से सुनें',
    testPhoto: 'फोटो जांचें',
    analyzePhoto: 'फोटो विश्लेषण',
    cameraStandby: 'कैमरा तैयार है',
    webcamUnavailable: 'कैमरा उपलब्ध नहीं',
    cameraStandbyDesc:
      'वस्तु पहचान, बाधा चेतावनी, दृश्य विवरण और आवाज़ मार्गदर्शन शुरू करने के लिए स्मार्ट असिस्ट शुरू करें चुनें।',
    returnToWebcam: 'कैमरे पर लौटें',
    photoAnalysis: 'फोटो सटीक विश्लेषण',
    loadingDetector: 'डिटेक्टर लोड हो रहा है...',
    edgeLocal: 'ऑफ़लाइन लोकल मोड',
    hybridMode: 'हाइब्रिड एज + क्लाउड',
    objectsSingular: 'वस्तु',
    objectsPlural: 'वस्तुएं',
    refiningBoxes: 'जांच हो रही है...',
    movingCloser: 'पास आ रहा है',

    scenePanelTitle: 'दृश्य, टेक्स्ट, दवा और मुद्रा रीडर',
    scenePanelEmpty:
      'दृश्य बताएं (D), लिखावट पढ़ें (T), दवा पहचान (B), या मुद्रा गिनती (C) चलाने के लिए बटन दबाएं या बोलें।',
    liveTrackedObjects: 'लाइव पहचानी गई वस्तुएं',
    activeCount: 'सक्रिय',
    recentVoiceAlerts: 'हाल के वॉइस अलर्ट',
    loggedCount: 'दर्ज',
    colObject: 'वस्तु',
    colZone: 'दिशा',
    colProximity: 'दूरी',
    colConf: 'सटीकता',
    noDetectionsScanning: 'लाइव कैमरा स्कैन हो रहा है। पहचानी गई वस्तुएं यहाँ दिखेंगी।',
    noDetectionsIdle: 'ऑब्जेक्ट ट्रैकिंग शुरू करने के लिए स्मार्ट असिस्ट शुरू करें या फोटो अपलोड करें।',
    noAlertsYet: 'स्वचालित चेतावनी, दवा/मुद्रा विवरण और नेविगेशन निर्देश यहाँ दिखाई देंगे।',
    pathway: 'रास्ता',
    identifiedHazards: 'संभावित खतरे',
    visiblePeople: 'दिखाई देने वाले लोग और गतिविधियाँ',
    recognizedText: 'पढ़ा गया टेक्स्ट और साइनबोर्ड',
    medicineTitle: 'दवा की पहचान',
    currencyTitle: 'मुद्रा की पहचान',
    expiry: 'एक्सपायरी',
    dosage: 'खुराक',
    total: 'कुल',
    walkingTo: 'पैदल रास्ता',
    openRoute: 'रास्ता खोलें',
    nextLabel: 'अगला',
    footerDisclaimer:
      'स्मार्ट असिस्ट एक सहायक प्रोटोटाइप है और यह सफेद छड़ी, गाइड डॉग या मानव सहायता का विकल्प नहीं है।',

    voiceLanguageTitle: 'आवाज़, भाषा और सुगम्यता',
    voiceLanguageDesc:
      'पूरे ऐप, लाइव ऑब्जेक्ट अलर्ट, आवाज़ पहचान और एआई मार्गदर्शन को अपनी पसंद की भाषा में बदलें।',
    selectLanguageLabel: 'ऐप और आवाज़ की भाषा',
    lightMode: 'लाइट मोड',
    darkMode: 'डार्क मोड',
    speechRate: 'बोलने की गति',
    voiceVolume: 'आवाज़ का स्तर',
    savedHomeLabel: 'घर का पता ("घर जाना है" कमांड के लिए)',
    saveHomeBtn: 'पता सहेजें',
    saving: 'सहेजा जा रहा है...',
    aiRouterTitle: 'एआई राउटर और गोपनीयता नियंत्रण',
    voiceCommandRef: 'संपूर्ण वॉइस कमांड सूची',
    keyboardShortcuts: 'कीबोर्ड शॉर्टकट',
    safetyNotice: 'महत्वपूर्ण सुरक्षा सूचना',
    historyTitle: 'गतिविधि और पहचान इतिहास',
    signInHistoryTitle: 'इतिहास देखने के लिए साइन इन करें',
    signInGoogle: 'Google से साइन इन करें',
    refresh: 'ताज़ा करें',
    clearAll: 'सब हटाएं',
    tabDetections: 'पहचान',
    tabAlerts: 'वॉइस अलर्ट',
    tabNavigation: 'नेविगेशन',

    msgStarted: 'स्मार्ट असिस्ट शुरू हो गया है। वस्तु पहचान लोड हो रही है।',
    msgDetectionActive: 'वस्तु पहचान अब सक्रिय है।',
    msgStopped: 'स्मार्ट असिस्ट रोक दिया गया है।',
    msgAlreadyRunning: 'स्मार्ट असिस्ट पहले से चल रहा है।',
    msgCameraNotActive: 'कैमरा चालू नहीं है। पहले स्मार्ट असिस्ट शुरू करें या फोटो चुनें।',
    msgNoPrevious: 'दोहराने के लिए अभी कोई पिछली सूचना नहीं है।',
    msgVoiceOn: 'आवाज़ मार्गदर्शन चालू हो गया है।',
    msgVoiceMuted: 'आवाज़ बंद की जा रही है।',
    msgHandsFreeOn: 'हैंड्स-फ्री लगातार सुनना चालू है। कभी भी कोई कमांड बोलें।',
    msgHandsFreeOff: 'हैंड्स-फ्री सुनना रोक दिया गया है।',
    msgSosDismissed: 'इमरजेंसी SOS अलर्ट बंद कर दिया गया है।',
    msgNavStopped: 'नेविगेशन रोक दिया गया है।',
    msgNoObstacles: 'सामने कोई स्पष्ट बाधा या वस्तु नहीं दिखी।',
    msgPrecisionDetected: 'सटीक स्कैन में दिखा',
    msgFrontPrefix: 'आपके सामने',
    msgLeftPrefix: 'आपके बाईं ओर',
    msgRightPrefix: 'आपके दाईं ओर',
  },
  'mr-IN': {
    ...EN,
    navVision: 'लाइव्ह व्हिजन',
    navNavigation: 'नेव्हिगेशन',
    navSafety: 'सुरक्षा आणि SOS',
    navHistory: 'इतिहास',
    navSettings: 'सेटिंग्ज',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
    speakCommand: 'आवाजात बोला',
    listening: 'ऐकत आहे',
    handsFree: 'हँड्स-फ्री',
    handsFreeOn: 'हँड्स-फ्री सुरू',
    commandPlaceholder:
      'बोला किंवा लिहा: "आजूबाजूचे सांगा", "औषध ओळखा", "पैसे मोजा", "हिंदीत बोला", "इमर्जन्सी SOS"...',
    helpHint: 'सर्व कमांड ऐकण्यासाठी "Help" बोला',
    hearing: 'ऐकत आहे',
    languageLabel: 'भाषा',
    autoDetectLanguage: 'ऑटो-डिटेक्ट',

    startSmartAssist: 'स्मार्ट असिस्ट सुरू करा',
    startAssist: 'सुरू करा',
    stopAssist: 'थांबवा',
    voiceOn: 'आवाज सुरू',
    voiceOff: 'आवाज बंद',
    precisionScan: 'अचूक स्कॅन',
    scanning: 'स्कॅन सुरू...',
    describeScene: 'दृश्य सांगा',
    analyzing: 'तपासणी सुरू...',
    readText: 'मजकूर वाचा',
    reading: 'वाचत आहे...',
    medicine: 'औषध ओळख',
    currency: 'चलन मोजणी',
    counting: 'मोजत आहे...',
    voiceCommand: 'व्हॉइस कमांड',
    repeatLast: 'पुन्हा ऐका',
    testPhoto: 'फोटो तपासा',
    analyzePhoto: 'फोटो विश्लेषण',
    cameraStandby: 'कॅमेरा सज्ज आहे',
    webcamUnavailable: 'कॅमेरा उपलब्ध नाही',
    cameraStandbyDesc:
      'वस्तू ओळख, अडथळा इशारे, दृश्य वर्णन आणि आवाज मार्गदर्शन सुरू करण्यासाठी स्मार्ट असिस्ट सुरू करा निवडा.',
    returnToWebcam: 'कॅमेऱ्यावर परत जा',
    photoAnalysis: 'फोटो अचूक विश्लेषण',
    loadingDetector: 'डिटेक्टर लोड होत आहे...',
    edgeLocal: 'ऑफलाइन लोकल मोड',
    hybridMode: 'हायब्रिड एज + क्लाउड',
    objectsSingular: 'वस्तू',
    objectsPlural: 'वस्तू',
    refiningBoxes: 'तपासणी सुरू...',
    movingCloser: 'जवळ येत आहे',

    scenePanelTitle: 'दृश्य, मजकूर, औषध आणि चलन वाचक',
    scenePanelEmpty:
      'दृश्य सांगा (D), मजकूर वाचा (T), औषध ओळख (B), किंवा चलन मोजणी (C) साठी बटण दाबा किंवा बोला.',
    liveTrackedObjects: 'लाइव्ह ओळखलेल्या वस्तू',
    activeCount: 'सक्रिय',
    recentVoiceAlerts: 'अलीकडील आवाज इशारे',
    loggedCount: 'नोंदवलेले',
    colObject: 'वस्तू',
    colZone: 'दिशा',
    colProximity: 'अंतर',
    colConf: 'अचूकता',
    noDetectionsScanning: 'लाइव्ह कॅमेरा स्कॅन सुरू आहे. ओळखलेल्या वस्तू येथे दिसतील.',
    noDetectionsIdle: 'वस्तू ट्रॅकिंग सुरू करण्यासाठी स्मार्ट असिस्ट सुरू करा किंवा फोटो निवडा.',
    noAlertsYet: 'स्वयंचलित इशारे, औषध/चलन वाचन आणि नेव्हिगेशन सूचना येथे दिसतील.',
    pathway: 'मार्ग',
    identifiedHazards: 'संभाव्य धोके',
    visiblePeople: 'दिसणारे लोक आणि कृती',
    recognizedText: 'वाचलेला मजकूर आणि फलक',
    medicineTitle: 'औषध ओळख',
    currencyTitle: 'चलन ओळख',
    expiry: 'अंतिम तारीख',
    dosage: 'मात्रा',
    total: 'एकूण',
    walkingTo: 'चालण्याचा मार्ग',
    openRoute: 'मार्ग उघडा',
    nextLabel: 'पुढील',
    footerDisclaimer:
      'स्मार्ट असिस्ट हा सहाय्यक प्रोटोटाइप आहे आणि पांढरी काठी, गाईड डॉग किंवा मानवी मदतीची जागा घेऊ शकत नाही.',

    voiceLanguageTitle: 'आवाज, भाषा आणि सुगम्यता',
    voiceLanguageDesc:
      'संपूर्ण इंटरफेस, लाइव्ह वस्तू इशारे, आवाज ओळख आणि एआय मार्गदर्शन तुमच्या आवडत्या भाषेत बदला.',
    selectLanguageLabel: 'अ‍ॅप आणि आवाजाची भाषा',
    lightMode: 'लाइट मोड',
    darkMode: 'डार्क मोड',
    speechRate: 'बोलण्याचा वेग',
    voiceVolume: 'आवाजाची पातळी',
    savedHomeLabel: 'जतन केलेला घराचा पत्ता ("घरी जायचे आहे" साठी)',
    saveHomeBtn: 'पत्ता जतन करा',
    saving: 'जतन होत आहे...',
    aiRouterTitle: 'एआय राउटर आणि गोपनीयता नियंत्रणे',
    voiceCommandRef: 'संपूर्ण व्हॉइस कमांड यादी',
    keyboardShortcuts: 'कीबोर्ड शॉर्टकट',
    safetyNotice: 'महत्त्वाची सुरक्षा सूचना',
    historyTitle: 'क्रियाकलाप आणि ओळख इतिहास',
    signInHistoryTitle: 'इतिहास पाहण्यासाठी साइन इन करा',
    signInGoogle: 'Google ने साइन इन करा',
    refresh: 'रिफ्रेश',
    clearAll: 'सर्व पुसा',
    tabDetections: 'ओळख',
    tabAlerts: 'आवाज इशारे',
    tabNavigation: 'नेव्हिगेशन',

    msgStarted: 'स्मार्ट असिस्ट सुरू झाले आहे. वस्तू ओळख लोड होत आहे.',
    msgDetectionActive: 'वस्तू ओळख आता सक्रिय आहे.',
    msgStopped: 'स्मार्ट असिस्ट थांबवले आहे.',
    msgAlreadyRunning: 'स्मार्ट असिस्ट आधीच सुरू आहे.',
    msgCameraNotActive: 'कॅमेरा सुरू नाही. आधी स्मार्ट असिस्ट सुरू करा किंवा फोटो अपलोड करा.',
    msgNoPrevious: 'पुन्हा सांगण्यासाठी अजून कोणतीही सूचना नाही.',
    msgVoiceOn: 'आवाज मार्गदर्शन सुरू झाले आहे.',
    msgVoiceMuted: 'आवाज बंद करत आहे.',
    msgHandsFreeOn: 'हँड्स-फ्री सतत ऐकणे सुरू झाले आहे. कधीही कमांड बोला.',
    msgHandsFreeOff: 'हँड्स-फ्री ऐकणे थांबवले आहे.',
    msgSosDismissed: 'इमर्जन्सी SOS इशारा बंद केला आहे.',
    msgNavStopped: 'नेव्हिगेशन थांबवले आहे.',
    msgNoObstacles: 'समोर कोणताही स्पष्ट अडथळा किंवा वस्तू आढळली नाही.',
    msgPrecisionDetected: 'अचूक स्कॅनमध्ये आढळले',
    msgFrontPrefix: 'तुमच्या समोर',
    msgLeftPrefix: 'तुमच्या डावीकडे',
    msgRightPrefix: 'तुमच्या उजवीकडे',
  },
  'ta-IN': {
    ...EN,
    navVision: 'நேரடி பார்வை',
    navNavigation: 'வழிகாட்டல்',
    navSafety: 'பாதுகாப்பு & SOS',
    navHistory: 'வரலாறு',
    navSettings: 'அமைப்புகள்',
    signIn: 'உள்நுழைக',
    signOut: 'வெளியேறு',
    speakCommand: 'குரல் கட்டளை',
    listening: 'கேட்கிறது',
    handsFree: 'ஹேண்ட்ஸ்-ஃப்ரீ',
    handsFreeOn: 'ஹேண்ட்ஸ்-ஃப்ரீ இயக்கம்',
    languageLabel: 'மொழி',
    autoDetectLanguage: 'தானாகக் கண்டறி',
    startSmartAssist: 'ஸ்மார்ட் அசிஸ்ட் தொடங்கு',
    startAssist: 'தொடங்கு',
    stopAssist: 'நிறுத்து',
    voiceOn: 'குரல் இயக்கம்',
    voiceOff: 'குரல் முடக்கம்',
    precisionScan: 'துல்லிய ஸ்கேன்',
    describeScene: 'காட்சியை விவரி',
    readText: 'உரையைப் படி',
    medicine: 'மருந்து',
    currency: 'பணம்',
    repeatLast: 'மீண்டும் கேள்',
    testPhoto: 'புகைப்படம்',
    analyzePhoto: 'புகைப்பட ஆய்வு',
    liveTrackedObjects: 'கண்டறியப்பட்ட பொருட்கள்',
    recentVoiceAlerts: 'சமீபத்திய குரல் எச்சரிக்கைகள்',
    voiceLanguageTitle: 'குரல், மொழி & அணுகல்தன்மை',
    selectLanguageLabel: 'செயலி & குரல் மொழி',
    msgStarted: 'ஸ்மார்ட் அசிஸ்ட் தொடங்கியது. பொருள் கண்டறிதல் ஏற்றப்படுகிறது.',
    msgDetectionActive: 'பொருள் கண்டறிதல் செயல்பாட்டில் உள்ளது.',
    msgStopped: 'ஸ்மார்ட் அசிஸ்ட் நிறுத்தப்பட்டது.',
    msgFrontPrefix: 'உங்களுக்கு முன்னால்',
    msgLeftPrefix: 'உங்கள் இடதுபுறம்',
    msgRightPrefix: 'உங்கள் வலதுபுறம்',
  },
  'te-IN': {
    ...EN,
    navVision: 'లైవ్ విజన్',
    navNavigation: 'నావిగేషన్',
    navSafety: 'భద్రత & SOS',
    navHistory: 'చరిత్ర',
    navSettings: 'సెట్టింగ్‌లు',
    signIn: 'సైన్ ఇన్',
    signOut: 'సైన్ అవుట్',
    speakCommand: 'వాయిస్ కమాండ్',
    listening: 'వింటోంది',
    handsFree: 'హ్యాండ్స్-ఫ్రీ',
    handsFreeOn: 'హ్యాండ్స్-ఫ్రీ ఆన్',
    languageLabel: 'భాష',
    autoDetectLanguage: 'ఆటో-డిటెక్ట్',
    startSmartAssist: 'స్మార్ట్ అసిస్ట్ ప్రారంభించు',
    startAssist: 'ప్రారంభించు',
    stopAssist: 'ఆపు',
    voiceOn: 'వాయిస్ ఆన్',
    voiceOff: 'వాయిస్ ఆఫ్',
    precisionScan: 'ఖచ్చితమైన స్కాన్',
    describeScene: 'దృశ్యాన్ని వివరించు',
    readText: 'టెక్స్ట్ చదువు',
    medicine: 'మందు',
    currency: 'కరెన్సీ',
    repeatLast: 'మళ్ళీ విను',
    testPhoto: 'ఫోటో పరీక్ష',
    analyzePhoto: 'ఫోటో విశ్లేషణ',
    liveTrackedObjects: 'గుర్తించిన వస్తువులు',
    recentVoiceAlerts: 'ఇటీవలి వాయిస్ అలర్ట్‌లు',
    voiceLanguageTitle: 'వాయిస్, భాష & యాక్సెసిబిలిటీ',
    selectLanguageLabel: 'యాప్ & వాయిస్ భాష',
    msgStarted: 'స్మార్ట్ అసిస్ట్ ప్రారంభమైంది. వస్తువుల గుర్తింపు లోడ్ అవుతోంది.',
    msgDetectionActive: 'వస్తువుల గుర్తింపు యాక్టివ్‌గా ఉంది.',
    msgStopped: 'స్మార్ట్ అసిస్ట్ ఆపివేయబడింది.',
    msgFrontPrefix: 'మీ ముందు',
    msgLeftPrefix: 'మీ ఎడమ వైపు',
    msgRightPrefix: 'మీ కుడి వైపు',
  },
  'kn-IN': {
    ...EN,
    navVision: 'ಲೈವ್ ವಿಷನ್',
    navNavigation: 'ನ್ಯಾವಿಗೇಷನ್',
    navSafety: 'ಸುರಕ್ಷತೆ & SOS',
    navHistory: 'ಇತಿಹಾಸ',
    navSettings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
    signIn: 'ಸೈನ್ ಇನ್',
    signOut: 'ಸೈನ್ ಔಟ್',
    speakCommand: 'ಧ್ವನಿ ಆಜ್ಞೆ',
    listening: 'ಕೇಳುತ್ತಿದೆ',
    languageLabel: 'ಭಾಷೆ',
    autoDetectLanguage: 'ಸ್ವಯಂ ಪತ್ತೆ',
    startSmartAssist: 'ಸ್ಮಾರ್ಟ್ ಅಸಿಸ್ಟ್ ಪ್ರಾರಂಭಿಸಿ',
    startAssist: 'ಪ್ರಾರಂಭಿಸಿ',
    stopAssist: 'ನಿಲ್ಲಿಸಿ',
    voiceOn: 'ಧ್ವನಿ ಆನ್',
    voiceOff: 'ಧ್ವನಿ ಆಫ್',
    precisionScan: 'ನಿಖರ ಸ್ಕ್ಯಾನ್',
    describeScene: 'ದೃಶ್ಯ ವಿವರಿಸಿ',
    readText: 'ಪಠ್ಯ ಓದಿ',
    medicine: 'ಔಷಧಿ',
    currency: 'ಕರೆನ್ಸಿ',
    repeatLast: 'ಮತ್ತೆ ಕೇಳಿ',
    liveTrackedObjects: 'ಪತ್ತೆಯಾದ ವಸ್ತುಗಳು',
    recentVoiceAlerts: 'ಇತ್ತೀಚಿನ ಧ್ವನಿ ಎಚ್ಚರಿಕೆಗಳು',
    voiceLanguageTitle: 'ಧ್ವನಿ, ಭಾಷೆ ಮತ್ತು ಪ್ರವೇಶಸಾಧ್ಯತೆ',
    selectLanguageLabel: 'ಆ್ಯಪ್ ಮತ್ತು ಧ್ವನಿ ಭಾಷೆ',
    msgStarted: 'ಸ್ಮಾರ್ಟ್ ಅಸಿಸ್ಟ್ ಪ್ರಾರಂಭವಾಗಿದೆ. ವಸ್ತು ಪತ್ತೆ ಲೋಡ್ ಆಗುತ್ತಿದೆ.',
    msgDetectionActive: 'ವಸ್ತು ಪತ್ತೆ ಸಕ್ರಿಯವಾಗಿದೆ.',
    msgStopped: 'ಸ್ಮಾರ್ಟ್ ಅಸಿಸ್ಟ್ ನಿಲ್ಲಿಸಲಾಗಿದೆ.',
    msgFrontPrefix: 'ನಿಮ್ಮ ಮುಂದೆ',
    msgLeftPrefix: 'ನಿಮ್ಮ ಎಡಭಾಗದಲ್ಲಿ',
    msgRightPrefix: 'ನಿಮ್ಮ ಬಲಭಾಗದಲ್ಲಿ',
  },
  'gu-IN': {
    ...EN,
    navVision: 'લાઇવ વિઝન',
    navNavigation: 'નેવિગેશન',
    navSafety: 'સુરક્ષા અને SOS',
    navHistory: 'ઇતિહાસ',
    navSettings: 'સેટિંગ્સ',
    signIn: 'સાઇન ઇન',
    signOut: 'સાઇન આઉટ',
    speakCommand: 'વૉઇસ કમાન્ડ',
    listening: 'સાંભળે છે',
    languageLabel: 'ભાષા',
    autoDetectLanguage: 'ઓટો-ડિટેક્ટ',
    startSmartAssist: 'સ્માર્ટ અસિસ્ટ શરૂ કરો',
    startAssist: 'શરૂ કરો',
    stopAssist: 'બંધ કરો',
    voiceOn: 'અવાજ ચાલુ',
    voiceOff: 'અવાજ બંધ',
    precisionScan: 'ચોક્કસ સ્કેન',
    describeScene: 'દ્રશ્ય જણાવો',
    readText: 'લખાણ વાંચો',
    medicine: 'દવા',
    currency: 'ચલણ',
    repeatLast: 'ફરી સાંભળો',
    liveTrackedObjects: 'ઓળખાયેલ વસ્તુઓ',
    recentVoiceAlerts: 'તાજેતરના વૉઇસ એલર્ટ',
    voiceLanguageTitle: 'અવાજ, ભાષા અને સુગમતા',
    selectLanguageLabel: 'એપ અને અવાજની ભાષા',
    msgStarted: 'સ્માર્ટ અસિસ્ટ શરૂ થયું છે. વસ્તુ ઓળખ લોડ થઈ રહી છે.',
    msgDetectionActive: 'વસ્તુ ઓળખ હવે સક્રિય છે.',
    msgStopped: 'સ્માર્ટ અસિસ્ટ બંધ કરવામાં આવ્યું છે.',
    msgFrontPrefix: 'તમારી સામે',
    msgLeftPrefix: 'તમારી ડાબી બાજુ',
    msgRightPrefix: 'તમારી જમણી બાજુ',
  },
  'bn-IN': {
    ...EN,
    navVision: 'লাইভ ভিশন',
    navNavigation: 'নেভিগেশন',
    navSafety: 'নিরাপত্তা ও SOS',
    navHistory: 'ইতিহাস',
    navSettings: 'সেটিংস',
    signIn: 'সাইন ইন',
    signOut: 'সাইন আউট',
    speakCommand: 'ভয়েস কমান্ড',
    listening: 'শুনছে',
    languageLabel: 'ভাষা',
    autoDetectLanguage: 'অটো-ডিটেক্ট',
    startSmartAssist: 'স্মার্ট অ্যাসিস্ট শুরু করুন',
    startAssist: 'শুরু করুন',
    stopAssist: 'থামান',
    voiceOn: 'ভয়েস চালু',
    voiceOff: 'ভয়েস বন্ধ',
    precisionScan: 'নিখুঁত স্ক্যান',
    describeScene: 'দৃশ্য বলুন',
    readText: 'লেখা পড়ুন',
    medicine: 'ওষুধ',
    currency: 'টাকা গুনুন',
    repeatLast: 'আবার শুনুন',
    liveTrackedObjects: 'শনাক্ত করা বস্তু',
    recentVoiceAlerts: 'সাম্প্রতিক ভয়েস সতর্কতা',
    voiceLanguageTitle: 'ভয়েস, ভাষা এবং অ্যাক্সেসিবিলিটি',
    selectLanguageLabel: 'অ্যাপ এবং ভয়েস ভাষা',
    msgStarted: 'স্মার্ট অ্যাসিস্ট শুরু হয়েছে। বস্তু শনাক্তকরণ লোড হচ্ছে।',
    msgDetectionActive: 'বস্তু শনাক্তকরণ সক্রিয় হয়েছে।',
    msgStopped: 'স্মার্ট অ্যাসিস্ট বন্ধ করা হয়েছে।',
    msgFrontPrefix: 'আপনার সামনে',
    msgLeftPrefix: 'আপনার বাম দিকে',
    msgRightPrefix: 'আপনার ডান দিকে',
  },
  'es-ES': {
    ...EN,
    navVision: 'Visión en Vivo',
    navNavigation: 'Navegación',
    navSafety: 'Seguridad y SOS',
    navHistory: 'Historial',
    navSettings: 'Ajustes',
    signIn: 'Iniciar sesión',
    signOut: 'Cerrar sesión',
    speakCommand: 'Comando de Voz',
    listening: 'Escuchando',
    handsFree: 'Manos Libres',
    handsFreeOn: 'Manos Libres Activo',
    commandPlaceholder:
      'Control por voz: "Describir entorno", "Leer letrero", "Identificar medicina", "Cambiar a inglés", "Emergencia SOS"...',
    helpHint: 'Di "Ayuda" para escuchar los comandos',
    hearing: 'Escuchando',
    languageLabel: 'Idioma',
    autoDetectLanguage: 'Detectar idioma',
    startSmartAssist: 'Iniciar Smart Assist',
    startAssist: 'Iniciar',
    stopAssist: 'Detener',
    voiceOn: 'Voz Activa',
    voiceOff: 'Voz Silenciada',
    precisionScan: 'Escaneo Preciso',
    scanning: 'Escaneando...',
    describeScene: 'Describir Escena',
    analyzing: 'Analizando...',
    readText: 'Leer Texto',
    reading: 'Leyendo...',
    medicine: 'Medicina',
    currency: 'Dinero',
    counting: 'Contando...',
    voiceCommand: 'Voz',
    repeatLast: 'Repetir',
    testPhoto: 'Probar Foto',
    analyzePhoto: 'Analizar Foto',
    cameraStandby: 'Cámara en espera',
    webcamUnavailable: 'Cámara no disponible',
    cameraStandbyDesc:
      'Selecciona Iniciar Smart Assist para activar la detección de objetos, alertas de obstáculos y guía por voz.',
    returnToWebcam: 'Volver a la cámara',
    liveTrackedObjects: 'Objetos Detectados',
    recentVoiceAlerts: 'Alertas de Voz Recientes',
    scenePanelTitle: 'Escena, Texto, Medicina y Dinero',
    voiceLanguageTitle: 'Voz, Idioma y Accesibilidad',
    selectLanguageLabel: 'Idioma de la App y Voz',
    lightMode: 'Modo Claro',
    darkMode: 'Modo Oscuro',
    speechRate: 'Velocidad de voz',
    voiceVolume: 'Volumen',
    historyTitle: 'Historial de Actividad',
    refresh: 'Actualizar',
    clearAll: 'Borrar Todo',
    msgStarted: 'Smart Assist iniciado. Cargando detección de objetos.',
    msgDetectionActive: 'La detección de objetos está activa.',
    msgStopped: 'Smart Assist detenido.',
    msgAlreadyRunning: 'Smart Assist ya está en funcionamiento.',
    msgNoPrevious: 'No hay ningún anuncio anterior todavía.',
    msgVoiceOn: 'Guía por voz activada.',
    msgVoiceMuted: 'Silenciando voz.',
    msgNavStopped: 'Navegación detenida.',
    msgNoObstacles: 'No se detectaron obstáculos ni objetos claros.',
    msgPrecisionDetected: 'El escaneo detectó',
    msgFrontPrefix: 'Frente a ti',
    msgLeftPrefix: 'A tu izquierda',
    msgRightPrefix: 'A tu derecha',
  },
  'fr-FR': {
    ...EN,
    navVision: 'Vision en Direct',
    navNavigation: 'Navigation',
    navSafety: 'Sécurité et SOS',
    navHistory: 'Historique',
    navSettings: 'Paramètres',
    signIn: 'Connexion',
    signOut: 'Déconnexion',
    speakCommand: 'Commande Vocale',
    listening: 'Écoute',
    handsFree: 'Mains Libres',
    handsFreeOn: 'Mains Libres Actif',
    commandPlaceholder:
      'Contrôle vocal : "Décrire la scène", "Lire le panneau", "Identifier médicament", "Passer en anglais", "SOS"...',
    helpHint: 'Dites "Aide" pour entendre les commandes',
    hearing: 'Écoute',
    languageLabel: 'Langue',
    autoDetectLanguage: 'Détection auto',
    startSmartAssist: 'Démarrer Smart Assist',
    startAssist: 'Démarrer',
    stopAssist: 'Arrêter',
    voiceOn: 'Voix Active',
    voiceOff: 'Voix Coupée',
    precisionScan: 'Scan Précis',
    scanning: 'Analyse...',
    describeScene: 'Décrire la Scène',
    analyzing: 'Analyse...',
    readText: 'Lire le Texte',
    reading: 'Lecture...',
    medicine: 'Médicament',
    currency: 'Monnaie',
    counting: 'Comptage...',
    voiceCommand: 'Voix',
    repeatLast: 'Répéter',
    testPhoto: 'Tester Photo',
    analyzePhoto: 'Analyser Photo',
    cameraStandby: 'Caméra en veille',
    webcamUnavailable: 'Caméra indisponible',
    cameraStandbyDesc:
      'Sélectionnez Démarrer Smart Assist pour activer la détection d’objets, les alertes d’obstacles et le guidage vocal.',
    returnToWebcam: 'Retour à la caméra',
    liveTrackedObjects: 'Objets Détectés',
    recentVoiceAlerts: 'Alertes Vocales Récentes',
    scenePanelTitle: 'Scène, Texte, Médicament et Monnaie',
    voiceLanguageTitle: 'Voix, Langue et Accessibilité',
    selectLanguageLabel: 'Langue de l’application et de la voix',
    lightMode: 'Mode Clair',
    darkMode: 'Mode Sombre',
    speechRate: 'Vitesse vocale',
    voiceVolume: 'Volume',
    historyTitle: 'Historique d’activité',
    refresh: 'Actualiser',
    clearAll: 'Tout effacer',
    msgStarted: 'Smart Assist démarré. Chargement de la détection d’objets.',
    msgDetectionActive: 'La détection d’objets est active.',
    msgStopped: 'Smart Assist arrêté.',
    msgAlreadyRunning: 'Smart Assist est déjà actif.',
    msgNoPrevious: 'Aucune annonce précédente pour le moment.',
    msgVoiceOn: 'Guidage vocal activé.',
    msgVoiceMuted: 'Désactivation de la voix.',
    msgNavStopped: 'Navigation arrêtée.',
    msgNoObstacles: 'Aucun obstacle ni objet distinct détecté.',
    msgPrecisionDetected: 'Objets détectés',
    msgFrontPrefix: 'Devant vous',
    msgLeftPrefix: 'À votre gauche',
    msgRightPrefix: 'À votre droite',
  },
  'ml-IN': {
    ...EN,
    navVision: 'ലൈവ് വിഷൻ',
    navNavigation: 'നാവിഗേഷൻ',
    navSafety: 'സുരക്ഷ & SOS',
    navHistory: 'ചരിത്രം',
    navSettings: 'ക്രമീകരണങ്ങൾ',
    speakCommand: 'വോയ്സ് കമാൻഡ്',
    listening: 'കേൾക്കുന്നു',
    languageLabel: 'ഭാഷ',
    autoDetectLanguage: 'ഓട്ടോ-ഡിറ്റക്ട്',
    startSmartAssist: 'സ്മാർട്ട് അസിസ്റ്റ് തുടങ്ങുക',
    startAssist: 'തുടങ്ങുക',
    stopAssist: 'നിർത്തുക',
    describeScene: 'ദൃശ്യം വിവരിക്കുക',
    readText: 'എഴുത്ത് വായിക്കുക',
    medicine: 'മരുന്ന്',
    currency: 'പണം',
    repeatLast: 'വീണ്ടും കേൾക്കുക',
    voiceLanguageTitle: 'ശബ്ദം, ഭാഷ & പ്രവേശനക്ഷമത',
    selectLanguageLabel: 'ആപ്പ് & ശബ്ദ ഭാഷ',
    msgStarted: 'സ്മാർട്ട് അസിസ്റ്റ് ആരംഭിച്ചു. വസ്തു തിരിച്ചറിയൽ ലോഡ് ചെയ്യുന്നു.',
    msgDetectionActive: 'വസ്തു തിരിച്ചറിയൽ സജീവമാണ്.',
    msgStopped: 'സ്മാർട്ട് അസിസ്റ്റ് നിർത്തി.',
    msgFrontPrefix: 'നിങ്ങളുടെ മുന്നിൽ',
    msgLeftPrefix: 'നിങ്ങളുടെ ഇടതുവശത്ത്',
    msgRightPrefix: 'നിങ്ങളുടെ വലതുവശത്ത്',
  },
  'pa-IN': {
    ...EN,
    navVision: 'ਲਾਈਵ ਵਿਜ਼ਨ',
    navNavigation: 'ਨੇਵੀਗੇਸ਼ਨ',
    navSafety: 'ਸੁਰੱਖਿਆ ਅਤੇ SOS',
    navHistory: 'ਇਤਿਹਾਸ',
    navSettings: 'ਸੈਟਿੰਗਾਂ',
    speakCommand: 'ਵੌਇਸ ਕਮਾਂਡ',
    listening: 'ਸੁਣ ਰਿਹਾ ਹੈ',
    languageLabel: 'ਭਾਸ਼ਾ',
    autoDetectLanguage: 'ਆਟੋ-ਡਿਟੈਕਟ',
    startSmartAssist: 'ਸਮਾਰਟ ਅਸਿਸਟ ਸ਼ੁਰੂ ਕਰੋ',
    startAssist: 'ਸ਼ੁਰੂ ਕਰੋ',
    stopAssist: 'ਰੋਕੋ',
    describeScene: 'ਦ੍ਰਿਸ਼ ਦੱਸੋ',
    readText: 'ਲਿਖਤ ਪੜ੍ਹੋ',
    medicine: 'ਦਵਾਈ',
    currency: 'ਪੈਸੇ',
    repeatLast: 'ਦੁਬਾਰਾ ਸੁਣੋ',
    voiceLanguageTitle: 'ਆਵਾਜ਼, ਭਾਸ਼ਾ ਅਤੇ ਪਹੁੰਚਯੋਗਤਾ',
    selectLanguageLabel: 'ਐਪ ਅਤੇ ਆਵਾਜ਼ ਦੀ ਭਾਸ਼ਾ',
    msgStarted: 'ਸਮਾਰਟ ਅਸਿਸਟ ਸ਼ੁਰੂ ਹੋ ਗਿਆ ਹੈ। ਵਸਤੂ ਪਛਾਣ ਲੋਡ ਹੋ ਰਹੀ ਹੈ।',
    msgDetectionActive: 'ਵਸਤੂ ਪਛਾਣ ਹੁਣ ਸਰਗਰਮ ਹੈ।',
    msgStopped: 'ਸਮਾਰਟ ਅਸਿਸਟ ਬੰਦ ਕਰ ਦਿੱਤਾ ਗਿਆ ਹੈ।',
    msgFrontPrefix: 'ਤੁਹਾਡੇ ਸਾਹਮਣੇ',
    msgLeftPrefix: 'ਤੁਹਾਡੇ ਖੱਬੇ ਪਾਸੇ',
    msgRightPrefix: 'ਤੁਹਾਡੇ ਸੱਜੇ ਪਾਸੇ',
  },
  'ur-IN': {
    ...EN,
    navVision: 'لائیو وژن',
    navNavigation: 'نیویگیشن',
    navSafety: 'حفاظت اور SOS',
    navHistory: 'تاریخ',
    navSettings: 'سیٹنگز',
    speakCommand: 'وائس کمانڈ',
    listening: 'سن رہا ہے',
    languageLabel: 'زبان',
    autoDetectLanguage: 'آٹو ڈیٹیکٹ',
    startSmartAssist: 'اسمارٹ اسسٹ شروع کریں',
    startAssist: 'شروع کریں',
    stopAssist: 'روکیں',
    describeScene: 'منظر بتائیں',
    readText: 'تحریر پڑھیں',
    medicine: 'دوا',
    currency: 'کرنسی',
    repeatLast: 'دوبارہ سنیں',
    voiceLanguageTitle: 'آواز، زبان اور رسائی',
    selectLanguageLabel: 'ایپ اور آواز کی زبان',
    msgStarted: 'اسمارٹ اسسٹ شروع ہو گیا ہے۔ اشیاء کی شناخت لوڈ ہو رہی ہے۔',
    msgDetectionActive: 'اشیاء کی شناخت فعال ہے۔',
    msgStopped: 'اسمارٹ اسسٹ بند کر دیا گیا ہے۔',
    msgFrontPrefix: 'آپ کے سامنے',
    msgLeftPrefix: 'آپ کے بائیں جانب',
    msgRightPrefix: 'آپ کے دائیں جانب',
  },
  'de-DE': {
    ...EN,
    navVision: 'Live-Ansicht',
    navNavigation: 'Navigation',
    navSafety: 'Sicherheit & SOS',
    navHistory: 'Verlauf',
    navSettings: 'Einstellungen',
    speakCommand: 'Sprachbefehl',
    listening: 'Hört zu',
    handsFree: 'Freisprechen',
    handsFreeOn: 'Freisprechen An',
    languageLabel: 'Sprache',
    autoDetectLanguage: 'Automatisch',
    startSmartAssist: 'Smart Assist starten',
    startAssist: 'Starten',
    stopAssist: 'Stoppen',
    voiceOn: 'Stimme An',
    voiceOff: 'Stimme Aus',
    describeScene: 'Szene beschreiben',
    readText: 'Text lesen',
    medicine: 'Medizin',
    currency: 'Geld',
    repeatLast: 'Wiederholen',
    voiceLanguageTitle: 'Stimme, Sprache & Barrierefreiheit',
    selectLanguageLabel: 'App- & Sprachauswahl',
    msgStarted: 'Smart Assist gestartet. Objekterkennung wird geladen.',
    msgDetectionActive: 'Objekterkennung ist aktiv.',
    msgStopped: 'Smart Assist gestoppt.',
    msgFrontPrefix: 'Vor dir',
    msgLeftPrefix: 'Links von dir',
    msgRightPrefix: 'Rechts von dir',
  },
  'ar-SA': {
    ...EN,
    navVision: 'الرؤية المباشرة',
    navNavigation: 'الملاحة',
    navSafety: 'الأمان و SOS',
    navHistory: 'السجل',
    navSettings: 'الإعدادات',
    speakCommand: 'أمر صوتي',
    listening: 'يستمع',
    languageLabel: 'اللغة',
    autoDetectLanguage: 'كشف تلقائي',
    startSmartAssist: 'ابدأ المساعد الذكي',
    startAssist: 'ابدأ',
    stopAssist: 'إيقاف',
    describeScene: 'وصف المشهد',
    readText: 'قراءة النص',
    medicine: 'دواء',
    currency: 'عملة',
    repeatLast: 'تكرار',
    voiceLanguageTitle: 'الصوت واللغة وسهولة الوصول',
    selectLanguageLabel: 'لغة التطبيق والصوت',
    msgStarted: 'بدأ المساعد الذكي. جارٍ تحميل التعرف على الأشياء.',
    msgDetectionActive: 'التعرف على الأشياء نشط الآن.',
    msgStopped: 'تم إيقاف المساعد الذكي.',
    msgFrontPrefix: 'أمامك',
    msgLeftPrefix: 'على يسارك',
    msgRightPrefix: 'على يمينك',
  },
};

export function getTranslations(lang: SupportedLanguage): UiTranslations {
  return TRANSLATIONS[lang] ?? EN;
}

// --- Localized Object Names, Directions & Tracker Voice Alerts ---

const OBJECT_NAME_MAP: Record<string, Partial<Record<SupportedLanguage, string>>> = {
  person: {
    'hi-IN': 'व्यक्ति',
    'mr-IN': 'व्यक्ती',
    'ta-IN': 'நபர்',
    'te-IN': 'వ్యక్తి',
    'kn-IN': 'ವ್ಯಕ್ತಿ',
    'gu-IN': 'વ્યક્તિ',
    'bn-IN': 'ব্যক্তি',
    'es-ES': 'persona',
    'fr-FR': 'personne',
  },
  chair: {
    'hi-IN': 'कुर्सी',
    'mr-IN': 'खुर्ची',
    'ta-IN': 'நாற்காலி',
    'te-IN': 'కుర్చీ',
    'kn-IN': 'ಕುರ್ಚಿ',
    'gu-IN': 'ખુરશી',
    'bn-IN': 'চেয়ার',
    'es-ES': 'silla',
    'fr-FR': 'chaise',
  },
  table: {
    'hi-IN': 'मेज़',
    'mr-IN': 'टेबल',
    'ta-IN': 'மேசை',
    'te-IN': 'టేబుల్',
    'kn-IN': 'ಮೇಜು',
    'gu-IN': 'ટેબલ',
    'bn-IN': 'টেবিল',
    'es-ES': 'mesa',
    'fr-FR': 'table',
  },
  'dining table': {
    'hi-IN': 'मेज़',
    'mr-IN': 'टेबल',
    'ta-IN': 'மேசை',
    'te-IN': 'టేబుల్',
    'kn-IN': 'ಮೇಜು',
    'gu-IN': 'ટેબલ',
    'bn-IN': 'টেবিল',
    'es-ES': 'mesa',
    'fr-FR': 'table',
  },
  car: {
    'hi-IN': 'कार',
    'mr-IN': 'कार',
    'ta-IN': 'கார்',
    'te-IN': 'కారు',
    'kn-IN': 'ಕಾರು',
    'gu-IN': 'કાર',
    'bn-IN': 'গাড়ি',
    'es-ES': 'coche',
    'fr-FR': 'voiture',
  },
  bus: {
    'hi-IN': 'बस',
    'mr-IN': 'बस',
    'ta-IN': 'பேருந்து',
    'te-IN': 'బస్సు',
    'kn-IN': 'ಬಸ್',
    'gu-IN': 'બસ',
    'bn-IN': 'বাস',
    'es-ES': 'autobús',
    'fr-FR': 'bus',
  },
  truck: {
    'hi-IN': 'ट्रक',
    'mr-IN': 'ट्रक',
    'ta-IN': 'லாரி',
    'te-IN': 'ట్రక్కు',
    'kn-IN': 'ಟ್ರಕ್',
    'gu-IN': 'ટ્રક',
    'bn-IN': 'ট্রাক',
    'es-ES': 'camión',
    'fr-FR': 'camion',
  },
  motorcycle: {
    'hi-IN': 'मोटरसाइकिल',
    'mr-IN': 'मोटारसायकल',
    'ta-IN': 'மோட்டார் சைக்கிள்',
    'te-IN': 'మోటార్ సైకిల్',
    'kn-IN': 'ಬೈಕ್',
    'gu-IN': 'બાઇક',
    'bn-IN': 'মোটরসাইকেল',
    'es-ES': 'motocicleta',
    'fr-FR': 'moto',
  },
  bicycle: {
    'hi-IN': 'साइकिल',
    'mr-IN': 'सायकल',
    'ta-IN': 'மிதிவண்டி',
    'te-IN': 'సైకిల్',
    'kn-IN': 'ಸೈಕಲ್',
    'gu-IN': 'સાયકલ',
    'bn-IN': 'সাইকেল',
    'es-ES': 'bicicleta',
    'fr-FR': 'vélo',
  },
  door: {
    'hi-IN': 'दरवाज़ा',
    'mr-IN': 'दरवाजा',
    'ta-IN': 'கதவு',
    'te-IN': 'తలుపు',
    'kn-IN': 'ಬಾಗಿಲು',
    'gu-IN': 'દરવાજો',
    'bn-IN': 'দরজা',
    'es-ES': 'puerta',
    'fr-FR': 'porte',
  },
  staircase: {
    'hi-IN': 'सीढ़ियाँ',
    'mr-IN': 'जिना',
    'ta-IN': 'படிக்கட்டு',
    'te-IN': 'మెట్లు',
    'kn-IN': 'ಮೆಟ್ಟಿಲುಗಳು',
    'gu-IN': 'સીડી',
    'bn-IN': 'সিঁড়ি',
    'es-ES': 'escalera',
    'fr-FR': 'escalier',
  },
  stairs: {
    'hi-IN': 'सीढ़ियाँ',
    'mr-IN': 'पायऱ्या',
    'ta-IN': 'படிகள்',
    'te-IN': 'మెట్లు',
    'kn-IN': 'ಮೆಟ್ಟಿಲುಗಳು',
    'gu-IN': 'પગથિયાં',
    'bn-IN': 'সিঁড়ি',
    'es-ES': 'escaleras',
    'fr-FR': 'escaliers',
  },
  bottle: {
    'hi-IN': 'बोतल',
    'mr-IN': 'बाटली',
    'ta-IN': 'பாட்டில்',
    'te-IN': 'బాటిల్',
    'kn-IN': 'ಬಾಟಲಿ',
    'gu-IN': 'બોટલ',
    'bn-IN': 'বোতল',
    'es-ES': 'botella',
    'fr-FR': 'bouteille',
  },
  'cell phone': {
    'hi-IN': 'मोबाइल फ़ोन',
    'mr-IN': 'मोबाईल फोन',
    'ta-IN': 'மொபைல் போன்',
    'te-IN': 'మొబైల్ ఫోన్',
    'kn-IN': 'ಮೊಬೈಲ್ ಫೋನ್',
    'gu-IN': 'મોબાઇલ ફોન',
    'bn-IN': 'মোবাইল ফোন',
    'es-ES': 'teléfono móvil',
    'fr-FR': 'téléphone',
  },
  'mobile phone': {
    'hi-IN': 'मोबाइल फ़ोन',
    'mr-IN': 'मोबाईल फोन',
    'ta-IN': 'மொபைல் போன்',
    'te-IN': 'మొబైల్ ఫోన్',
    'kn-IN': 'ಮೊಬೈಲ್ ಫೋನ್',
    'gu-IN': 'મોબાઇલ ફોન',
    'bn-IN': 'মোবাইল ফোন',
    'es-ES': 'teléfono móvil',
    'fr-FR': 'téléphone',
  },
  laptop: {
    'hi-IN': 'लैपटॉप',
    'mr-IN': 'लॅपटॉप',
    'ta-IN': 'மடிக்கணினி',
    'te-IN': 'ల్యాప్‌టాప్',
    'kn-IN': 'ಲ್ಯಾಪ್‌ಟಾಪ್',
    'gu-IN': 'લેપટોપ',
    'bn-IN': 'ল্যাপটপ',
    'es-ES': 'portátil',
    'fr-FR': 'ordinateur portable',
  },
  backpack: {
    'hi-IN': 'बैग',
    'mr-IN': 'बॅग',
    'ta-IN': 'பை',
    'te-IN': 'బ్యాగ్',
    'kn-IN': 'ಬ್ಯಾಗ್',
    'gu-IN': 'બેગ',
    'bn-IN': 'ব্যাগ',
    'es-ES': 'mochila',
    'fr-FR': 'sac à dos',
  },
  dog: {
    'hi-IN': 'कुत्ता',
    'mr-IN': 'कुत्रा',
    'ta-IN': 'நாய்',
    'te-IN': 'కుక్క',
    'kn-IN': 'ನಾಯಿ',
    'gu-IN': 'કૂતરો',
    'bn-IN': 'কুকুর',
    'es-ES': 'perro',
    'fr-FR': 'chien',
  },
  cat: {
    'hi-IN': 'बिल्ली',
    'mr-IN': 'मांजर',
    'ta-IN': 'பூனை',
    'te-IN': 'పిల్లి',
    'kn-IN': 'ಬೆಕ್ಕು',
    'gu-IN': 'બિલાડી',
    'bn-IN': 'বিড়াল',
    'es-ES': 'gato',
    'fr-FR': 'chat',
  },
  'traffic light': {
    'hi-IN': 'ट्रैफिक लाइट',
    'mr-IN': 'ट्रॅफिक सिग्नल',
    'ta-IN': 'போக்குவரத்து விளக்கு',
    'te-IN': 'ట్రాఫిక్ సిగ్నల్',
    'kn-IN': 'ಟ್ರಾಫಿಕ್ ಸಿಗ್ನಲ್',
    'gu-IN': 'ટ્રાફિક સિગ્નલ',
    'bn-IN': 'ট্র্যাফিক সিগন্যাল',
    'es-ES': 'semáforo',
    'fr-FR': 'feu de circulation',
  },
  couch: {
    'hi-IN': 'सोफा',
    'mr-IN': 'सोफा',
    'ta-IN': 'சோபா',
    'te-IN': 'సోఫా',
    'kn-IN': 'ಸೋಫಾ',
    'gu-IN': 'સોફા',
    'bn-IN': 'সোফা',
    'es-ES': 'sofá',
    'fr-FR': 'canapé',
  },
  bed: {
    'hi-IN': 'बिस्तर',
    'mr-IN': 'पलंग',
    'ta-IN': 'படுக்கை',
    'te-IN': 'మంచం',
    'kn-IN': 'ಹಾಸಿಗೆ',
    'gu-IN': 'પલંગ',
    'bn-IN': 'বিছানা',
    'es-ES': 'cama',
    'fr-FR': 'lit',
  },
  cup: {
    'hi-IN': 'कप',
    'mr-IN': 'कप',
    'ta-IN': 'கோப்பை',
    'te-IN': 'కప్పు',
    'kn-IN': 'ಕಪ್',
    'gu-IN': 'કપ',
    'bn-IN': 'কাপ',
    'es-ES': 'taza',
    'fr-FR': 'tasse',
  },
  book: {
    'hi-IN': 'किताब',
    'mr-IN': 'पुस्तक',
    'ta-IN': 'புத்தகம்',
    'te-IN': 'పుస్తకం',
    'kn-IN': 'ಪುಸ್ತಕ',
    'gu-IN': 'પુસ્તક',
    'bn-IN': 'বই',
    'es-ES': 'libro',
    'fr-FR': 'livre',
  },
};

export function translateObjectName(name: string, lang: SupportedLanguage): string {
  const clean = name.trim().toLowerCase();
  if (lang === 'en-IN') return clean;
  return OBJECT_NAME_MAP[clean]?.[lang] ?? clean;
}

const DIRECTION_LABELS: Record<SupportedLanguage, Record<DirectionZone, string>> = {
  'en-IN': { left: 'on your left', ahead: 'in front of you', right: 'on your right' },
  'hi-IN': { left: 'आपके बाईं ओर', ahead: 'आपके सामने', right: 'आपके दाईं ओर' },
  'mr-IN': { left: 'तुमच्या डावीकडे', ahead: 'तुमच्या समोर', right: 'तुमच्या उजवीकडे' },
  'ta-IN': { left: 'உங்கள் இடதுபுறம்', ahead: 'உங்களுக்கு முன்னால்', right: 'உங்கள் வலதுபுறம்' },
  'te-IN': { left: 'మీ ఎడమ వైపు', ahead: 'మీ ముందు', right: 'మీ కుడి వైపు' },
  'kn-IN': { left: 'ನಿಮ್ಮ ಎಡಭಾಗದಲ್ಲಿ', ahead: 'ನಿಮ್ಮ ಮುಂದೆ', right: 'ನಿಮ್ಮ ಬಲಭಾಗದಲ್ಲಿ' },
  'gu-IN': { left: 'તમારી ડાબી બાજુ', ahead: 'તમારી સામે', right: 'તમારી જમણી બાજુ' },
  'bn-IN': { left: 'আপনার বাম দিকে', ahead: 'আপনার সামনে', right: 'আপনার ডান দিকে' },
  'es-ES': { left: 'a tu izquierda', ahead: 'frente a ti', right: 'a tu derecha' },
  'fr-FR': { left: 'à votre gauche', ahead: 'devant vous', right: 'à votre droite' },
  'ml-IN': { left: 'നിങ്ങളുടെ ഇടതുവശത്ത്', ahead: 'നിങ്ങളുടെ മുന്നിൽ', right: 'നിങ്ങളുടെ വലതുവശത്ത്' },
  'pa-IN': { left: 'ਤੁਹਾਡੇ ਖੱਬੇ ਪਾਸੇ', ahead: 'ਤੁਹਾਡੇ ਸਾਹਮਣੇ', right: 'ਤੁਹਾਡੇ ਸੱਜੇ ਪਾਸੇ' },
  'ur-IN': { left: 'آپ کے بائیں جانب', ahead: 'آپ کے سامنے', right: 'آپ کے دائیں جانب' },
  'de-DE': { left: 'links von dir', ahead: 'vor dir', right: 'rechts von dir' },
  'ar-SA': { left: 'على يسارك', ahead: 'أمامك', right: 'على يمينك' },
};

const DIRECTION_SHORT: Record<SupportedLanguage, Record<DirectionZone, string>> = {
  'en-IN': { left: 'Left', ahead: 'Ahead', right: 'Right' },
  'hi-IN': { left: 'बाएं', ahead: 'सामने', right: 'दाएं' },
  'mr-IN': { left: 'डावीकडे', ahead: 'समोर', right: 'उजवीकडे' },
  'ta-IN': { left: 'இடது', ahead: 'முன்', right: 'வலது' },
  'te-IN': { left: 'ఎడమ', ahead: 'ముందు', right: 'కుడి' },
  'kn-IN': { left: 'ಎಡ', ahead: 'ಮುಂದೆ', right: 'ಬಲ' },
  'gu-IN': { left: 'ડાબે', ahead: 'સામે', right: 'જમણે' },
  'bn-IN': { left: 'বাম', ahead: 'সামনে', right: 'ডান' },
  'ml-IN': { left: 'ഇടത്', ahead: 'മുന്നിൽ', right: 'വലത്' },
  'pa-IN': { left: 'ਖੱਬੇ', ahead: 'ਸਾਹਮਣੇ', right: 'ਸੱਜੇ' },
  'ur-IN': { left: 'بائیں', ahead: 'سامنے', right: 'دائیں' },
  'es-ES': { left: 'Izquierda', ahead: 'Frente', right: 'Derecha' },
  'fr-FR': { left: 'Gauche', ahead: 'Devant', right: 'Droite' },
  'de-DE': { left: 'Links', ahead: 'Vorne', right: 'Rechts' },
  'ar-SA': { left: 'يسار', ahead: 'أمام', right: 'يمين' },
};

export function translateDirectionPhrase(dir: DirectionZone, lang: SupportedLanguage): string {
  return (DIRECTION_LABELS[lang] ?? DIRECTION_LABELS['en-IN'])[dir];
}

export function translateDirectionShort(dir: DirectionZone, lang: SupportedLanguage): string {
  return (DIRECTION_SHORT[lang] ?? DIRECTION_SHORT['en-IN'])[dir];
}

const PROXIMITY_LABELS: Record<SupportedLanguage, Record<ProximityBand, string>> = {
  'en-IN': {
    'Very near': 'Very near',
    Near: 'Near',
    'Medium distance': 'Medium distance',
    Far: 'Far',
  },
  'hi-IN': {
    'Very near': 'बहुत पास',
    Near: 'पास',
    'Medium distance': 'मध्यम दूरी',
    Far: 'दूर',
  },
  'mr-IN': {
    'Very near': 'खूप जवळ',
    Near: 'जवळ',
    'Medium distance': 'मध्यम अंतर',
    Far: 'दूर',
  },
  'ta-IN': {
    'Very near': 'மிக அருகில்',
    Near: 'அருகில்',
    'Medium distance': 'நடுத்தர தூரம்',
    Far: 'தொலைவில்',
  },
  'te-IN': {
    'Very near': 'చాలా దగ్గరగా',
    Near: 'దగ్గరగా',
    'Medium distance': 'మధ్యస్థ దూరం',
    Far: 'దూరంగా',
  },
  'kn-IN': {
    'Very near': 'ಬಹಳ ಹತ್ತಿರ',
    Near: 'ಹತ್ತಿರ',
    'Medium distance': 'ಮಧ್ಯಮ ದೂರ',
    Far: 'ದೂರ',
  },
  'gu-IN': {
    'Very near': 'ખૂબ નજીક',
    Near: 'નજીક',
    'Medium distance': 'મધ્યમ અંતર',
    Far: 'દૂર',
  },
  'bn-IN': {
    'Very near': 'খুব কাছে',
    Near: 'কাছে',
    'Medium distance': 'মাঝারি দূরত্ব',
    Far: 'দূরে',
  },
  'ml-IN': {
    'Very near': 'വളരെ അടുത്ത്',
    Near: 'അടുത്ത്',
    'Medium distance': 'ഇടത്തരം ദൂരം',
    Far: 'അകലെ',
  },
  'pa-IN': {
    'Very near': 'ਬਹੁਤ ਨੇੜੇ',
    Near: 'ਨੇੜੇ',
    'Medium distance': 'ਦਰਮਿਆਨੀ ਦੂਰੀ',
    Far: 'ਦੂਰ',
  },
  'ur-IN': {
    'Very near': 'بہت قریب',
    Near: 'قریب',
    'Medium distance': 'درمیانہ فاصلہ',
    Far: 'دور',
  },
  'es-ES': {
    'Very near': 'Muy cerca',
    Near: 'Cerca',
    'Medium distance': 'Distancia media',
    Far: 'Lejos',
  },
  'fr-FR': {
    'Very near': 'Très proche',
    Near: 'Proche',
    'Medium distance': 'Distance moyenne',
    Far: 'Loin',
  },
  'de-DE': {
    'Very near': 'Sehr nah',
    Near: 'Nah',
    'Medium distance': 'Mittlere Distanz',
    Far: 'Weit',
  },
  'ar-SA': {
    'Very near': 'قريب جداً',
    Near: 'قريب',
    'Medium distance': 'مسافة متوسطة',
    Far: 'بعيد',
  },
};

export function translateProximity(band: ProximityBand, lang: SupportedLanguage): string {
  return (PROXIMITY_LABELS[lang] ?? PROXIMITY_LABELS['en-IN'])[band];
}

export type TrackerAlertKind =
  | 'critical_close'
  | 'vehicle_approaching'
  | 'traffic_light'
  | 'stairs_hazard'
  | 'obstacle_slow'
  | 'object_detected';

export function formatTrackerAlert(
  kind: TrackerAlertKind,
  rawObjectName: string,
  direction: DirectionZone,
  approxMeters: number | null,
  lang: SupportedLanguage,
): string {
  const obj = translateObjectName(rawObjectName, lang);
  const dir = translateDirectionPhrase(direction, lang);

  if (lang === 'hi-IN') {
    switch (kind) {
      case 'critical_close':
        return `चेतावनी! ${dir} बहुत पास ${obj} है।`;
      case 'vehicle_approaching':
        return `सावधान! ${dir} से ${obj} पास आ रहा है। रुकें और ट्रैफिक जांचें।`;
      case 'traffic_light':
        return 'आगे ट्रैफिक लाइट है। पार करने से पहले रुकें और ट्रैफिक जांचें।';
      case 'stairs_hazard':
        return `सावधान! ${dir} ${obj} है। संभलकर चलें।`;
      case 'obstacle_slow':
        return approxMeters !== null
          ? `कृपया धीमे चलें। लगभग ${approxMeters} मीटर आगे ${obj} है।`
          : `कृपया धीमे चलें। ${dir} ${obj} है।`;
      case 'object_detected':
        return approxMeters !== null
          ? `${dir} लगभग ${approxMeters} मीटर दूर ${obj} है।`
          : `${dir} ${obj} है।`;
    }
  }

  if (lang === 'mr-IN') {
    switch (kind) {
      case 'critical_close':
        return `इशारा! ${dir} खूप जवळ ${obj} आहे.`;
      case 'vehicle_approaching':
        return `सावधान! ${dir} ${obj} जवळ येत आहे. थांबा आणि वाहतूक तपासा.`;
      case 'traffic_light':
        return 'पुढे ट्रॅफिक सिग्नल आहे. रस्ता ओलांडण्यापूर्वी थांबा आणि वाहतूक तपासा.';
      case 'stairs_hazard':
        return `सावधान! ${dir} ${obj} आहे. काळजीपूर्वक चाला.`;
      case 'obstacle_slow':
        return approxMeters !== null
          ? `कृपया हळू चाला. सुमारे ${approxMeters} मीटर पुढे ${obj} आहे.`
          : `कृपया हळू चाला. ${dir} ${obj} आहे.`;
      case 'object_detected':
        return approxMeters !== null
          ? `${dir} सुमारे ${approxMeters} मीटर अंतरावर ${obj} आहे.`
          : `${dir} ${obj} आहे.`;
    }
  }

  if (lang === 'ta-IN') {
    switch (kind) {
      case 'critical_close':
        return `எச்சரிக்கை! ${dir} மிக அருகில் ${obj} உள்ளது.`;
      case 'vehicle_approaching':
        return `கவனம்! ${dir} ${obj} நெருங்கி வருகிறது. நின்று போக்குவரத்தைப் பாருங்கள்.`;
      case 'traffic_light':
        return 'முன்னால் போக்குவரத்து விளக்கு உள்ளது. கடப்பதற்கு முன் நின்று கவனியுங்கள்.';
      case 'stairs_hazard':
        return `கவனம்! ${dir} ${obj} உள்ளது. கவனமாகச் செல்லுங்கள்.`;
      case 'obstacle_slow':
        return `மெதுவாகச் செல்லுங்கள். ${dir} ${obj} உள்ளது.`;
      case 'object_detected':
        return approxMeters !== null
          ? `${dir} சுமார் ${approxMeters} மீட்டர் தூரத்தில் ${obj} உள்ளது.`
          : `${dir} ${obj} உள்ளது.`;
    }
  }

  if (lang === 'te-IN') {
    switch (kind) {
      case 'critical_close':
        return `హెచ్చరిక! ${dir} చాలా దగ్గరగా ${obj} ఉంది.`;
      case 'vehicle_approaching':
        return `జాగ్రత్త! ${dir} ${obj} దగ్గరకు వస్తోంది. ఆగి ట్రాఫిక్ గమనించండి.`;
      case 'traffic_light':
        return 'ముందు ట్రాఫిక్ సిగ్నల్ ఉంది. దాటే ముందు ఆగి ట్రాఫిక్ చూసుకోండి.';
      case 'stairs_hazard':
        return `జాగ్రత్త! ${dir} ${obj} ఉంది. జాగ్రత్తగా నడవండి.`;
      case 'obstacle_slow':
        return `దయచేసి నెమ్మదిగా నడవండి. ${dir} ${obj} ఉంది.`;
      case 'object_detected':
        return approxMeters !== null
          ? `${dir} సుమారు ${approxMeters} మీటర్ల దూరంలో ${obj} ఉంది.`
          : `${dir} ${obj} ఉంది.`;
    }
  }

  if (lang === 'kn-IN') {
    switch (kind) {
      case 'critical_close':
        return `ಎಚ್ಚರಿಕೆ! ${dir} ಬಹಳ ಹತ್ತಿರದಲ್ಲಿ ${obj} ಇದೆ.`;
      case 'vehicle_approaching':
        return `ಜಾಗ್ರತೆ! ${dir} ${obj} ಹತ್ತಿರ ಬರುತ್ತಿದೆ. ನಿಂತು ಸಂಚಾರ ಗಮನಿಸಿ.`;
      case 'traffic_light':
        return 'ಮುಂದೆ ಟ್ರಾಫಿಕ್ ಸಿಗ್ನಲ್ ಇದೆ. ದಾಟುವ ಮೊದಲು ನಿಂತು ಗಮನಿಸಿ.';
      case 'stairs_hazard':
        return `ಜಾಗ್ರತೆ! ${dir} ${obj} ಇದೆ. ಎಚ್ಚರಿಕೆಯಿಂದ ನಡೆಯಿರಿ.`;
      case 'obstacle_slow':
        return `ದಯವಿಟ್ಟು ನಿಧಾನವಾಗಿ ನಡೆಯಿರಿ. ${dir} ${obj} ಇದೆ.`;
      case 'object_detected':
        return approxMeters !== null
          ? `${dir} ಸುಮಾರು ${approxMeters} ಮೀಟರ್ ದೂರದಲ್ಲಿ ${obj} ಇದೆ.`
          : `${dir} ${obj} ಇದೆ.`;
    }
  }

  if (lang === 'gu-IN') {
    switch (kind) {
      case 'critical_close':
        return `ચેતવણી! ${dir} ખૂબ નજીક ${obj} છે.`;
      case 'vehicle_approaching':
        return `સાવધાન! ${dir} થી ${obj} નજીક આવી રહ્યું છે. થોભો અને ટ્રાફિક જુઓ.`;
      case 'traffic_light':
        return 'આગળ ટ્રાફિક સિગ્નલ છે. રસ્તો ઓળંગતા પહેલા થોભો અને ટ્રાફિક જુઓ.';
      case 'stairs_hazard':
        return `સાવધાન! ${dir} ${obj} છે. સાવચેતીથી ચાલો.`;
      case 'obstacle_slow':
        return `કૃપા કરીને ધીમે ચાલો. ${dir} ${obj} છે.`;
      case 'object_detected':
        return approxMeters !== null
          ? `${dir} આશરે ${approxMeters} મીટર દૂર ${obj} છે.`
          : `${dir} ${obj} છે.`;
    }
  }

  if (lang === 'bn-IN') {
    switch (kind) {
      case 'critical_close':
        return `সতর্কতা! ${dir} খুব কাছে ${obj} রয়েছে।`;
      case 'vehicle_approaching':
        return `সাবধান! ${dir} থেকে ${obj} এগিয়ে আসছে। থামুন এবং ট্র্যাফিক দেখুন।`;
      case 'traffic_light':
        return 'সামনে ট্র্যাফিক সিগন্যাল আছে। পার হওয়ার আগে থামুন এবং ট্র্যাফিক দেখুন।';
      case 'stairs_hazard':
        return `সাবধান! ${dir} ${obj} আছে। সাবধানে চলুন।`;
      case 'obstacle_slow':
        return `অনুগ্রহ করে ধীরে চলুন। ${dir} ${obj} আছে।`;
      case 'object_detected':
        return approxMeters !== null
          ? `${dir} প্রায় ${approxMeters} মিটার দূরে ${obj} আছে।`
          : `${dir} ${obj} আছে।`;
    }
  }

  if (lang === 'es-ES') {
    switch (kind) {
      case 'critical_close':
        return `¡Advertencia! Hay un ${obj} muy cerca ${dir}.`;
      case 'vehicle_approaching':
        return `¡Precaución! Un ${obj} se acerca ${dir}. Detente y revisa el tráfico.`;
      case 'traffic_light':
        return 'Hay un semáforo adelante. Detente y revisa el tráfico antes de cruzar.';
      case 'stairs_hazard':
        return `¡Precaución! ${obj} detectada ${dir}. Avanza con cuidado.`;
      case 'obstacle_slow':
        return approxMeters !== null
          ? `Por favor reduce el paso. Hay un ${obj} a unos ${approxMeters} metros.`
          : `Por favor reduce el paso. Hay un ${obj} ${dir}.`;
      case 'object_detected':
        return approxMeters !== null
          ? `Hay un ${obj} ${dir}, a aproximadamente ${approxMeters} metros.`
          : `Hay un ${obj} ${dir}.`;
    }
  }

  if (lang === 'fr-FR') {
    switch (kind) {
      case 'critical_close':
        return `Attention ! ${obj} très proche ${dir}.`;
      case 'vehicle_approaching':
        return `Prudence ! ${obj} s'approche ${dir}. Arrêtez-vous et vérifiez la circulation.`;
      case 'traffic_light':
        return 'Un feu de circulation est devant vous. Arrêtez-vous avant de traverser.';
      case 'stairs_hazard':
        return `Prudence ! ${obj} détecté ${dir}. Avancez prudemment.`;
      case 'obstacle_slow':
        return approxMeters !== null
          ? `Ralentissez. ${obj} à environ ${approxMeters} mètres.`
          : `Ralentissez. ${obj} ${dir}.`;
      case 'object_detected':
        return approxMeters !== null
          ? `${obj} ${dir}, à environ ${approxMeters} mètres.`
          : `${obj} ${dir}.`;
    }
  }

  if (lang === 'ml-IN') {
    switch (kind) {
      case 'critical_close':
        return `മുന്നറിയിപ്പ്! ${dir} വളരെ അടുത്ത് ${obj} ഉണ്ട്.`;
      case 'vehicle_approaching':
        return `ശ്രദ്ധിക്കുക! ${dir} ${obj} അടുക്കുന്നു. നിന്നു ഗതാഗതം പരിശോധിക്കുക.`;
      case 'traffic_light':
        return 'മുന്നിൽ ട്രാഫിക് സിഗ്നൽ ഉണ്ട്. കടക്കുന്നതിന് മുമ്പ് നിർത്തി പരിശോധിക്കുക.';
      case 'stairs_hazard':
        return `ശ്രദ്ധിക്കുക! ${dir} ${obj} ഉണ്ട്. സൂക്ഷിച്ചു നടക്കുക.`;
      case 'obstacle_slow':
        return `ദയവായി പതുക്കെ നടക്കുക. ${dir} ${obj} ഉണ്ട്.`;
      case 'object_detected':
        return approxMeters !== null
          ? `${dir} ഏകദേശം ${approxMeters} മീറ്റർ അകലെ ${obj} ഉണ്ട്.`
          : `${dir} ${obj} ഉണ്ട്.`;
    }
  }

  if (lang === 'pa-IN') {
    switch (kind) {
      case 'critical_close':
        return `ਚੇਤਾਵਨੀ! ${dir} ਬਹੁਤ ਨੇੜੇ ${obj} ਹੈ।`;
      case 'vehicle_approaching':
        return `ਸਾਵਧਾਨ! ${dir} ਤੋਂ ${obj} ਨੇੜੇ ਆ ਰਿਹਾ ਹੈ। ਰੁਕੋ ਅਤੇ ਟ੍ਰੈਫਿਕ ਦੇਖੋ।`;
      case 'traffic_light':
        return 'ਅੱਗੇ ਟ੍ਰੈਫਿਕ ਲਾਈਟ ਹੈ। ਪਾਰ ਕਰਨ ਤੋਂ ਪਹਿਲਾਂ ਰੁਕੋ ਅਤੇ ਟ੍ਰੈਫਿਕ ਦੇਖੋ।';
      case 'stairs_hazard':
        return `ਸਾਵਧਾਨ! ${dir} ${obj} ਹੈ। ਧਿਆਨ ਨਾਲ ਚੱਲੋ।`;
      case 'obstacle_slow':
        return `ਕਿਰਪਾ ਕਰਕੇ ਹੌਲੀ ਚੱਲੋ। ${dir} ${obj} ਹੈ।`;
      case 'object_detected':
        return approxMeters !== null
          ? `${dir} ਲਗਭਗ ${approxMeters} ਮੀਟਰ ਦੂਰ ${obj} ਹੈ।`
          : `${dir} ${obj} ਹੈ।`;
    }
  }

  if (lang === 'ur-IN') {
    switch (kind) {
      case 'critical_close':
        return `خبردار! ${dir} بہت قریب ${obj} ہے۔`;
      case 'vehicle_approaching':
        return `احتیاط! ${dir} سے ${obj} قریب آ رہا ہے۔ رکیں اور ٹریفک دیکھیں۔`;
      case 'traffic_light':
        return 'آگے ٹریفک سگنل ہے۔ پار کرنے سے پہلے رکیں اور ٹریفک دیکھیں۔';
      case 'stairs_hazard':
        return `احتیاط! ${dir} ${obj} ہے۔ سنبھل کر چلیں۔`;
      case 'obstacle_slow':
        return `براہ کرم آہستہ چلیں۔ ${dir} ${obj} ہے۔`;
      case 'object_detected':
        return approxMeters !== null
          ? `${dir} تقریباً ${approxMeters} میٹر دور ${obj} ہے۔`
          : `${dir} ${obj} ہے۔`;
    }
  }

  if (lang === 'de-DE') {
    switch (kind) {
      case 'critical_close':
        return `Warnung! ${obj} ist sehr nah ${dir}.`;
      case 'vehicle_approaching':
        return `Achtung! ${obj} nähert sich ${dir}. Bitte anhalten und den Verkehr prüfen.`;
      case 'traffic_light':
        return 'Vor dir ist eine Ampel. Halte an und prüfe den Verkehr vor dem Überqueren.';
      case 'stairs_hazard':
        return `Achtung! ${obj} ${dir} erkannt. Bitte vorsichtig gehen.`;
      case 'obstacle_slow':
        return `Bitte langsamer gehen. ${obj} ist ${dir}.`;
      case 'object_detected':
        return approxMeters !== null
          ? `${obj} ${dir}, etwa ${approxMeters} Meter entfernt.`
          : `${obj} ${dir}.`;
    }
  }

  if (lang === 'ar-SA') {
    switch (kind) {
      case 'critical_close':
        return `تحذير! يوجد ${obj} قريب جداً ${dir}.`;
      case 'vehicle_approaching':
        return `انتبه! يقترب ${obj} ${dir}. توقف وتحقق من حركة المرور.`;
      case 'traffic_light':
        return 'توجد إشارة مرور أمامك. توقف وتحقق من الطريق قبل العبور.';
      case 'stairs_hazard':
        return `انتبه! يوجد ${obj} ${dir}. تقدم بحذر.`;
      case 'obstacle_slow':
        return `يرجى التمهل. يوجد ${obj} ${dir}.`;
      case 'object_detected':
        return approxMeters !== null
          ? `يوجد ${obj} ${dir} على مسافة تقارب ${approxMeters} متر.`
          : `يوجد ${obj} ${dir}.`;
    }
  }

  // Default: English (clean, natural, zero color prefixes)
  const article = /^[aeiou]/i.test(obj) ? 'an' : 'a';
  switch (kind) {
    case 'critical_close':
      return `Warning! ${article === 'an' ? 'An' : 'A'} ${obj} is very close ${dir}.`;
    case 'vehicle_approaching':
      return `Caution! ${article === 'an' ? 'An' : 'A'} ${obj} appears to be approaching ${dir}. Stop and check traffic.`;
    case 'traffic_light':
      return 'A traffic light is visible ahead. Stop and check traffic before crossing.';
    case 'stairs_hazard':
      return `Caution! ${obj} detected ${dir}. Proceed carefully.`;
    case 'obstacle_slow':
      return approxMeters !== null
        ? `Please slow down. ${article === 'an' ? 'An' : 'A'} ${obj} is approximately ${approxMeters} metres ahead.`
        : `Please slow down. ${article === 'an' ? 'An' : 'A'} ${obj} is ${dir}.`;
    case 'object_detected':
      return approxMeters !== null
        ? `There is ${article} ${obj} ${dir}, approximately ${approxMeters} metres away.`
        : `There is ${article} ${obj} ${dir}.`;
  }
}
