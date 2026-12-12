// Starting categories for different ways of living. The Basic list is START in store.js.
// group: [name, 'need' | 'want', [subcategories]]. A subcategory ends with :w (want) or :a (ask) when it is not the same as need.
// sms: [shop words, where it goes]. { on, work, free }: depends on the day and time; a list = the app asks, and remembers the answer.
self.TEMPLATES = (() => {
  const social = ['🎉 Social', 'want', ['Friends out:w', 'Gifts for friends:w', 'Birthdays & events:w']], family = ['👪 Family', 'need', ['@people', 'Family treats:w', 'Gifts for family:w']];
  const personal = ['🧴 Personal', 'need', ['Clothes:w', 'Personal care', 'Phone reload', 'Health', 'Hobbies & fun:w']], fees = ['💵 Fees & fines', 'need', ['Bank fee', 'Fines']];
  const RIDE = /pick\s*me|\buber\b|kangaroo|taxi|\btuk\b|cab\b/i, FOOD = /pick\s*me\s*food|uber\s*eats|food\s*delivery/i, SHOP = /keells|cargills|arpico|glomark|\bspar\b|food\s*city|super\s*market|supermarket/i,
    EAT = /kfc|pizza|mcdonald|burger|domino|cafe|café|restaurant|bakery|java lounge|barista/i, TEL = /dialog|mobitel|airtel|hutch/i, NET = /\bslt\b|fibre|broadband/i, AI = /openai|chatgpt|claude|anthropic|suno|midjourney|elevenlabs|higgsfield/i,
    ADS = /facebk|facebook\s*ads?\b|google\s*ads\b|meta\s*ads?\b/i, PHARM = /pharm|osu\s*sala|healthguard|medic/i, HOSP = /hospital|asiri|nawaloka|durdans|hemas|channel/i, FUEL = /fuel|filling|ceypetco|\bioc\b|petrol|sinopec/i,
    SHOWS = /netflix|spotify|google|apple|youtube|icloud/i, BOOKS = /book\s*shop|stationer|sarasavi|gunasena/i, POWER = /\bceb\b|\bleco\b|electric/i, WATER = /water\s*board|nwsdb/i;
  return [
    { id: 'basic', e: '📒', name: 'Basic', about: 'Our usual list. Good for anyone', sms: [] },
    { id: 'home', e: '🏠', name: 'Work from home', about: 'Salary, freelance, projects, investments', income: ['💼 Salary', '💻 Freelance', '📈 Investment returns'], save: ['Unit trusts', 'Fixed deposit', 'Shares'],
      groups: [['💻 Work setup', 'need', ['Internet', 'Electricity share', 'Laptop & gear']], ['🤖 Work tools', 'need', ['Software & AI tools', 'Ads', 'Platform fees']], ['📁 Projects', 'need', ['@projects']], ['🏡 Home', 'need', ['Rent', 'Bills', 'Home items']],
        ['🍛 Food', 'need', ['Groceries', 'Food delivery:w']], ['🚖 Transport', 'need', ['Taxi', 'Fuel', 'Bus & train']], social, personal, family, fees],
      sms: [[AI, 'Software & AI tools'], [ADS, 'Ads'], [NET, 'Internet'], [TEL, 'Phone reload'], [SHOP, 'Groceries'], [FOOD, 'Food delivery'], [EAT, 'Friends out'], [RIDE, 'Taxi'], [FUEL, 'Fuel'], [PHARM, 'Health'], [HOSP, 'Health'], [SHOWS, 'Hobbies & fun']] },
    { id: 'office', e: '🧳', name: 'Boarding + office', about: 'Boarding fee, office travel, going home', income: ['💼 Salary', '🏠 Money from home'], save: ['Savings', 'Emergency fund'],
      groups: [['🛏️ Boarding', 'need', ['Boarding fee', 'Boarding food', 'Laundry', 'Utilities share']], ['💼 Office', 'need', ['Office travel', 'Office meals', 'Work items', 'Collections & events']], ['🚌 Transport', 'need', ['Going home', 'Personal travel:w']],
        ['🍛 Food', 'need', ['Groceries', 'Snacks & coffee:w']], social, personal, family, fees],
      sms: [[FOOD, 'Boarding food'], [RIDE, { on: 'ride', work: 'Office travel', free: ['Going home', 'Personal travel'] }], [EAT, { on: 'lunch', work: 'Office meals', free: 'Friends out' }], [SHOP, 'Groceries'], [TEL, 'Phone reload'], [PHARM, 'Health'], [HOSP, 'Health'], [SHOWS, 'Hobbies & fun']] },
    { id: 'student', e: '🎓', name: 'Student', about: 'Class fees, books, canteen, data', income: ['👛 Pocket money', '💼 Part-time job', '🎓 Scholarship'], save: ['Savings'],
      groups: [['📚 Study', 'need', ['Class fees', 'Exam fees', 'Books & stationery', 'Printing & photocopies']], ['🚌 Transport', 'need', ['Campus travel', 'Going home', 'Personal travel:w']], ['🍛 Food', 'need', ['Canteen', 'Groceries', 'Snacks & coffee:w']], ['📱 Phone', 'need', ['Data packs', 'Phone reload']],
        ['🛏️ Stay', 'need', ['Boarding or hostel fee', 'Laundry']], ['🎉 Social', 'want', ['Friends out:w', 'Gifts for friends:w', 'Batch trips & events:w']], ['🧴 Personal', 'need', ['Clothes:w', 'Personal care', 'Health', 'Hobbies & fun:w']], fees],
      sms: [[FOOD, 'Snacks & coffee'], [RIDE, { on: 'ride', work: 'Campus travel', free: ['Going home', 'Personal travel'] }], [TEL, 'Phone reload'], [BOOKS, 'Books & stationery'], [EAT, 'Friends out'], [SHOP, 'Groceries'], [PHARM, 'Health'], [HOSP, 'Health'], [SHOWS, 'Hobbies & fun']] },
    { id: 'family', e: '👪', name: 'Family household', about: 'Groceries, school, kids, bills, loan', income: ['💼 Salary', '💼 Second salary', '🏪 Business income', '🏠 Rent income', '🎁 Other income'], save: ['Emergency fund', "Children's future"],
      groups: [['🛒 Groceries', 'need', ['Supermarket', 'Vegetables & fish', 'Milk & baby items']], ['💡 Bills', 'need', ['Electricity', 'Water', 'Gas', 'Internet & TV', 'Phone reload']], ['🎒 Kids', 'need', ['School fees', 'Tuition classes', 'School van', 'Books & uniforms', 'Toys & fun:w']],
        ['🏡 Home', 'need', ['Rent or house loan', 'Home items', 'Repairs', 'Home help']], ['🚗 Vehicle', 'need', ['Fuel', 'Leasing or loan', 'Service & repairs', 'Insurance & licence']], ['🧘 Health', 'need', ['Medicine', 'Doctor & hospital', 'Insurance']], ['🍔 Eating out', 'want', ['Restaurants:w', 'Food delivery:w']],
        ['👪 Family', 'need', ['@people', 'Money to parents', 'Family outings:w', 'Gifts & functions:w', 'Charity:a']], ['🧴 Personal', 'need', ['Clothes:w', 'Personal care', 'Hobbies & fun:w']], fees],
      sms: [[FOOD, 'Food delivery'], [RIDE, ['Family outings', 'Kids']], [SHOP, 'Supermarket'], [NET, 'Internet & TV'], [TEL, 'Phone reload'], [POWER, 'Electricity'], [WATER, 'Water'], [FUEL, 'Fuel'], [PHARM, 'Medicine'], [HOSP, 'Doctor & hospital'], [EAT, 'Restaurants'], [SHOWS, 'Hobbies & fun']] },
  ];
})();
