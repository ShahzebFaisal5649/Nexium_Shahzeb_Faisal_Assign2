/** A small English to Urdu word list for key terms. It is not a translator. */
const WORDS: Record<string, string> = {
  water: 'پانی', garden: 'باغ', plant: 'پودا', soil: 'مٹی', food: 'خوراک', health: 'صحت', city: 'شہر',
  school: 'اسکول', student: 'طالب علم', teacher: 'استاد', education: 'تعلیم', book: 'کتاب', library: 'کتب خانہ',
  work: 'کام', business: 'کاروبار', market: 'بازار', money: 'پیسہ', price: 'قیمت', company: 'کمپنی',
  technology: 'ٹیکنالوجی', computer: 'کمپیوٹر', software: 'سافٹ ویئر', internet: 'انٹرنیٹ', data: 'ڈیٹا',
  design: 'ڈیزائن', research: 'تحقیق', science: 'سائنس', energy: 'توانائی', solar: 'شمسی', weather: 'موسم',
  climate: 'آب و ہوا', summer: 'گرمی', winter: 'سردی', morning: 'صبح', evening: 'شام', time: 'وقت',
  people: 'لوگ', family: 'خاندان', community: 'برادری', government: 'حکومت', road: 'سڑک', travel: 'سفر',
  home: 'گھر', house: 'گھر', sleep: 'نیند', exercise: 'ورزش', language: 'زبان', history: 'تاریخ',
  tree: 'درخت', rain: 'بارش', river: 'دریا', farmer: 'کسان', vegetable: 'سبزی', fruit: 'پھل',
  tomato: 'ٹماٹر', roof: 'چھت', sunlight: 'دھوپ', seed: 'بیج', habit: 'عادت', team: 'ٹیم',
};

export function glossaryFor(keywords: string[]): { en: string; ur: string }[] {
  const found = new Map<string, string>();
  for (const word of keywords) {
    const key = [word, word.replace(/es$/, ''), word.replace(/s$/, '')].find((k) => Object.hasOwn(WORDS, k));
    if (key) found.set(key, WORDS[key]);
  }
  return [...found].slice(0, 8).map(([en, ur]) => ({ en, ur }));
}
