/* PakkaBill — business type taxonomy (shared by signup, admin onboarding and
   the provider's My Services page).

   Research basis: IndiaMART India Business Directory category structure,
   Indian marketplace/trade classifications and everyday small trades across
   India. Labels are written with respect for every business owner's work — a barber
   shop, a fish stall and a software service are all businesses here.
   Suggested rates are editable starting hints only (indicative Indian market
   ranges) — the business always sets its own price. */
window.PB_BUSINESS_TYPES = [
  {
    id: 'food', name: 'Food & Beverage',
    subs: [
      { id: 'street-food', name: 'Street food, snacks & beverages', leaves: [
        { id: 'chaat-snacks', name: 'Chaat & snack stall', items: [
          { name: 'Chaat / snack plate', kind: 'service', rate: 60 },
          { name: 'Samosa / kachori (per piece)', kind: 'goods', rate: 20 },
          { name: 'Pav bhaji / vada pav plate', kind: 'service', rate: 80 },
          { name: 'Momos / rolls plate', kind: 'service', rate: 90 },
          { name: 'Packed snack box', kind: 'goods', rate: 100 },
        ] },
        { id: 'chai-juice', name: 'Tea stall, juice & beverage centre', items: [
          { name: 'Tea / coffee (per cup)', kind: 'goods', rate: 20 },
          { name: 'Fresh juice / shake', kind: 'goods', rate: 80 },
          { name: 'Lassi / cold beverage', kind: 'goods', rate: 60 },
          { name: 'Snacks combo', kind: 'goods', rate: 100 },
        ] },
        { id: 'egg-corner', name: 'Egg & non-veg street corner', items: [
          { name: 'Egg dish plate', kind: 'service', rate: 80 },
          { name: 'Chicken / kebab plate', kind: 'service', rate: 150 },
          { name: 'Roll / burger', kind: 'goods', rate: 90 },
        ] },
      ] },
      { id: 'home-kitchen', name: 'Home kitchen, tiffin & catering', leaves: [
        { id: 'tiffin', name: 'Tiffin & home meals', items: [
          { name: 'Veg thali / meal box', kind: 'goods', rate: 120 },
          { name: 'Monthly tiffin subscription', kind: 'service', rate: 3000 },
          { name: 'Special diet / Jain meal', kind: 'goods', rate: 150 },
        ] },
        { id: 'catering', name: 'Catering & event food service', items: [
          { name: 'Catering (per plate)', kind: 'service', rate: 250 },
          { name: 'Bulk order / party food', kind: 'service', rate: 3500 },
          { name: 'Live counter service', kind: 'service', rate: 5000 },
        ] },
        { id: 'cloud-kitchen', name: 'Cloud kitchen / home delivery food', items: [
          { name: 'Meal order (per person)', kind: 'goods', rate: 200 },
          { name: 'Weekly meal plan', kind: 'service', rate: 1800 },
        ] },
      ] },
      { id: 'sweets-bakery', name: 'Sweets, bakery & dairy treats', leaves: [
        { id: 'mithai', name: 'Sweets & savouries (mithai, namkeen)', items: [
          { name: 'Assorted mithai box (per kg)', kind: 'goods', rate: 550 },
          { name: 'Namkeen pack', kind: 'goods', rate: 120 },
          { name: 'Festive gift hamper', kind: 'goods', rate: 800 },
        ] },
        { id: 'bakery', name: 'Bakery, cakes & pastries', items: [
          { name: 'Fresh cream cake (per kg)', kind: 'goods', rate: 700 },
          { name: 'Custom celebration cake (per kg)', kind: 'goods', rate: 900 },
          { name: 'Pastry / cupcake (per piece)', kind: 'goods', rate: 80 },
          { name: 'Bread / bun pack', kind: 'goods', rate: 50 },
        ] },
        { id: 'icecream', name: 'Ice cream & dessert parlour', items: [
          { name: 'Ice cream (per scoop/pack)', kind: 'goods', rate: 80 },
          { name: 'Dessert / falooda', kind: 'service', rate: 150 },
          { name: 'Party ice cream order', kind: 'goods', rate: 600 },
        ] },
      ] },
      { id: 'restaurant-cafe', name: 'Restaurant, dhaba & café', leaves: [
        { id: 'restaurant', name: 'Restaurant / dhaba', items: [
          { name: 'Meal for two (dine-in)', kind: 'service', rate: 600 },
          { name: 'Family combo meal', kind: 'service', rate: 900 },
          { name: 'Party / bulk order', kind: 'service', rate: 3500 },
        ] },
        { id: 'cafe', name: 'Café & quick-service outlet', items: [
          { name: 'Coffee / beverage', kind: 'goods', rate: 150 },
          { name: 'Snack / sandwich', kind: 'goods', rate: 180 },
          { name: 'Combo meal', kind: 'goods', rate: 350 },
        ] },
      ] },
    ],
  },
  {
    id: 'fresh', name: 'Fresh Produce & Daily Needs',
    subs: [
      { id: 'produce', name: 'Fruit, vegetable & flowers', leaves: [
        { id: 'veg-stall', name: 'Fruit & vegetable stall', items: [
          { name: 'Vegetables (per kg)', kind: 'goods', rate: 40 },
          { name: 'Fruits (per kg)', kind: 'goods', rate: 80 },
          { name: 'Weekly vegetable basket', kind: 'goods', rate: 500 },
          { name: 'Home delivery order', kind: 'service', rate: 30 },
        ] },
        { id: 'flowers', name: 'Flowers & garlands', items: [
          { name: 'Flower garland', kind: 'goods', rate: 150 },
          { name: 'Fresh flower bunch', kind: 'goods', rate: 100 },
          { name: 'Puja flower set', kind: 'goods', rate: 80 },
          { name: 'Event flower decoration (per arrangement)', kind: 'service', rate: 800 },
        ] },
      ] },
      { id: 'fish-meat', name: 'Fish, meat & poultry', leaves: [
        { id: 'fish', name: 'Fish & seafood shop', items: [
          { name: 'Fresh fish (per kg)', kind: 'goods', rate: 350 },
          { name: 'Prawns / seafood (per kg)', kind: 'goods', rate: 500 },
          { name: 'Cleaned & cut service', kind: 'service', rate: 30 },
          { name: 'Dry fish (per kg)', kind: 'goods', rate: 400 },
        ] },
        { id: 'meat', name: 'Chicken & mutton shop', items: [
          { name: 'Chicken (per kg)', kind: 'goods', rate: 280 },
          { name: 'Mutton (per kg)', kind: 'goods', rate: 750 },
          { name: 'Eggs (per dozen)', kind: 'goods', rate: 90 },
          { name: 'Home delivery order', kind: 'service', rate: 30 },
        ] },
      ] },
      { id: 'daily-needs', name: 'Dairy, grocery & daily supplies', leaves: [
        { id: 'dairy', name: 'Dairy & milk booth', items: [
          { name: 'Milk (per litre)', kind: 'goods', rate: 65 },
          { name: 'Paneer / curd / ghee', kind: 'goods', rate: 120 },
          { name: 'Monthly milk delivery', kind: 'service', rate: 1800 },
        ] },
        { id: 'kirana', name: 'Kirana & grocery store', items: [
          { name: 'Grocery order (per kg/bag)', kind: 'goods', rate: 500 },
          { name: 'Monthly ration pack', kind: 'goods', rate: 2500 },
          { name: 'Home delivery', kind: 'service', rate: 30 },
        ] },
        { id: 'chakki-oil', name: 'Flour mill (chakki) & oil press', items: [
          { name: 'Wheat grinding (per kg)', kind: 'service', rate: 15 },
          { name: 'Fresh oil extraction (per kg)', kind: 'service', rate: 60 },
          { name: 'Custom flour blend', kind: 'goods', rate: 80 },
        ] },
        { id: 'water-ice', name: 'Water can & ice supply', items: [
          { name: 'Water can (20L)', kind: 'goods', rate: 40 },
          { name: 'Monthly water supply', kind: 'service', rate: 800 },
          { name: 'Ice block / bag supply', kind: 'goods', rate: 150 },
        ] },
      ] },
    ],
  },
  {
    id: 'retail', name: 'Shops & Retail Stores',
    subs: [
      { id: 'home-goods', name: 'Home, hardware & building supplies', leaves: [
        { id: 'hardware', name: 'Hardware & tools shop', items: [
          { name: 'Hardware items (per item)', kind: 'goods', rate: 150 },
          { name: 'Tools & fasteners', kind: 'goods', rate: 300 },
          { name: 'Paint & painting supplies', kind: 'goods', rate: 800 },
        ] },
        { id: 'electrical-store', name: 'Electrical & lighting store', items: [
          { name: 'Fans, lights & fittings', kind: 'goods', rate: 1200 },
          { name: 'Wires, switches & boards', kind: 'goods', rate: 400 },
          { name: 'Inverter & batteries', kind: 'goods', rate: 5000 },
        ] },
        { id: 'sanitary', name: 'Sanitaryware & plumbing store', items: [
          { name: 'Taps, fittings & pipes', kind: 'goods', rate: 500 },
          { name: 'Bathroom accessories', kind: 'goods', rate: 900 },
          { name: 'Water heaters / tanks', kind: 'goods', rate: 4500 },
        ] },
        { id: 'furniture-store', name: 'Furniture & furnishings store', items: [
          { name: 'Furniture item', kind: 'goods', rate: 8000 },
          { name: 'Mattress & bedding', kind: 'goods', rate: 5000 },
          { name: 'Curtains & home furnishing', kind: 'goods', rate: 1500 },
        ] },
      ] },
      { id: 'electronics-store', name: 'Electronics & appliance stores', leaves: [
        { id: 'mobile-store', name: 'Mobile & accessories shop', items: [
          { name: 'Mobile phone', kind: 'goods', rate: 12000 },
          { name: 'Accessories (cover, charger, earphones)', kind: 'goods', rate: 500 },
          { name: 'Recharge & bill payment service', kind: 'service', rate: 20 },
        ] },
        { id: 'computer-store', name: 'Computer & laptop store', items: [
          { name: 'Laptop / desktop sale', kind: 'goods', rate: 35000 },
          { name: 'Printer & accessories', kind: 'goods', rate: 8000 },
          { name: 'Peripherals & storage', kind: 'goods', rate: 1500 },
        ] },
        { id: 'appliance-store', name: 'Home appliance showroom', items: [
          { name: 'Television', kind: 'goods', rate: 25000 },
          { name: 'Washing machine / fridge', kind: 'goods', rate: 20000 },
          { name: 'Kitchen appliances', kind: 'goods', rate: 3500 },
        ] },
      ] },
      { id: 'personal-retail', name: 'Fashion, beauty & lifestyle stores', leaves: [
        { id: 'garment-shop', name: 'Readymade garments & fabric shop', items: [
          { name: 'Readymade garment', kind: 'goods', rate: 800 },
          { name: 'Fabric (per metre)', kind: 'goods', rate: 250 },
          { name: 'School / office uniform set', kind: 'goods', rate: 1200 },
        ] },
        { id: 'footwear-leather', name: 'Footwear & leather goods shop', items: [
          { name: 'Footwear pair', kind: 'goods', rate: 900 },
          { name: 'Bags & wallets', kind: 'goods', rate: 700 },
          { name: 'Leather accessories', kind: 'goods', rate: 600 },
        ] },
        { id: 'jewellery-store', name: 'Jewellery & ornament shop', items: [
          { name: 'Gold ornament (per gram)', kind: 'goods', rate: 7500 },
          { name: 'Silver article (per gram)', kind: 'goods', rate: 100 },
          { name: 'Fashion / imitation jewellery', kind: 'goods', rate: 300 },
          { name: 'Jewellery repair & polishing', kind: 'service', rate: 500 },
        ] },
        { id: 'cosmetics-store', name: 'Cosmetics & personal care store', items: [
          { name: 'Beauty & personal care products', kind: 'goods', rate: 400 },
          { name: 'Herbal / ayurvedic products', kind: 'goods', rate: 350 },
          { name: 'Gift set / combo', kind: 'goods', rate: 800 },
        ] },
      ] },
      { id: 'specialty-retail', name: 'Speciality & convenience stores', leaves: [
        { id: 'books-stationery', name: 'Books & stationery shop', items: [
          { name: 'Books & notebooks', kind: 'goods', rate: 250 },
          { name: 'Stationery items', kind: 'goods', rate: 50 },
          { name: 'School supplies kit', kind: 'goods', rate: 600 },
        ] },
        { id: 'sports-toys', name: 'Sports goods & toys shop', items: [
          { name: 'Sports equipment', kind: 'goods', rate: 1200 },
          { name: 'Toys & games', kind: 'goods', rate: 500 },
          { name: 'Cycle & accessories', kind: 'goods', rate: 6000 },
        ] },
        { id: 'gifts-crafts', name: 'Gifts, handicrafts & decor', items: [
          { name: 'Handicraft / decor item', kind: 'goods', rate: 600 },
          { name: 'Custom gift hamper', kind: 'goods', rate: 1000 },
          { name: 'Personalised gift', kind: 'goods', rate: 450 },
        ] },
        { id: 'general-store', name: 'General / departmental store', items: [
          { name: 'Household order', kind: 'goods', rate: 700 },
          { name: 'Monthly combo pack', kind: 'goods', rate: 2200 },
          { name: 'Home delivery', kind: 'service', rate: 30 },
        ] },
      ] },
    ],
  },
  {
    id: 'grooming', name: 'Personal Care & Grooming',
    subs: [
      { id: 'barber', name: 'Barber shop & men’s grooming', leaves: [
        { id: 'barber-core', name: 'Haircut & grooming services', items: [
          { name: 'Haircut — men', kind: 'service', rate: 150 },
          { name: 'Beard trim & shape', kind: 'service', rate: 100 },
          { name: 'Shave', kind: 'service', rate: 80 },
          { name: 'Hair colour', kind: 'service', rate: 300 },
          { name: 'Head massage', kind: 'service', rate: 150 },
          { name: 'Kids haircut', kind: 'service', rate: 100 },
        ] },
      ] },
      { id: 'beauty', name: 'Beauty parlour & ladies salon', leaves: [
        { id: 'beauty-services', name: 'Beauty & hair services', items: [
          { name: 'Threading (eyebrow)', kind: 'service', rate: 50 },
          { name: 'Waxing / clean-up', kind: 'service', rate: 500 },
          { name: 'Facial', kind: 'service', rate: 600 },
          { name: 'Hair spa / conditioning', kind: 'service', rate: 800 },
          { name: 'Manicure & pedicure', kind: 'service', rate: 700 },
          { name: 'Haircut & styling — women', kind: 'service', rate: 350 },
          { name: 'Bridal package', kind: 'service', rate: 8000 },
        ] },
      ] },
      { id: 'wellness-grooming', name: 'Spa, mehndi & specialised care', leaves: [
        { id: 'spa-massage', name: 'Spa & massage services', items: [
          { name: 'Relaxation massage (per session)', kind: 'service', rate: 1200 },
          { name: 'Spa package', kind: 'service', rate: 2500 },
          { name: 'Monthly wellness plan', kind: 'service', rate: 6000 },
        ] },
        { id: 'mehndi', name: 'Mehndi & occasion styling', items: [
          { name: 'Mehndi — hands (simple)', kind: 'service', rate: 300 },
          { name: 'Bridal mehndi', kind: 'service', rate: 3500 },
          { name: 'Occasion hair & makeup', kind: 'service', rate: 2500 },
        ] },
        { id: 'nail-tattoo', name: 'Nail art, tattoo & styling studio', items: [
          { name: 'Nail art / extensions', kind: 'service', rate: 800 },
          { name: 'Tattoo (small)', kind: 'service', rate: 2000 },
          { name: 'Piercing service', kind: 'service', rate: 500 },
        ] },
      ] },
    ],
  },
  {
    id: 'health', name: 'Medical & Health Services',
    subs: [
      { id: 'clinic-care', name: 'Clinics & practitioners', leaves: [
        { id: 'clinic', name: 'Doctor’s clinic / consultation', items: [
          { name: 'Consultation fee', kind: 'service', rate: 400 },
          { name: 'Follow-up visit', kind: 'service', rate: 250 },
          { name: 'Home visit', kind: 'service', rate: 800 },
        ] },
        { id: 'dental', name: 'Dental clinic', items: [
          { name: 'Dental consultation', kind: 'service', rate: 300 },
          { name: 'Cleaning & scaling', kind: 'service', rate: 1200 },
          { name: 'Filling / extraction', kind: 'service', rate: 1500 },
        ] },
        { id: 'pathology', name: 'Pathology lab & diagnostics', items: [
          { name: 'Basic health check-up', kind: 'service', rate: 800 },
          { name: 'Lab test (per test)', kind: 'service', rate: 350 },
          { name: 'Home sample collection', kind: 'service', rate: 100 },
        ] },
        { id: 'home-nursing', name: 'Home nursing & elderly care', items: [
          { name: 'Nursing visit (per shift)', kind: 'service', rate: 1200 },
          { name: 'Monthly care plan', kind: 'service', rate: 18000 },
          { name: 'Attendant service (per day)', kind: 'service', rate: 800 },
        ] },
      ] },
      { id: 'medical-retail', name: 'Pharmacy & health stores', leaves: [
        { id: 'medical-store', name: 'Medical store / pharmacy', items: [
          { name: 'Medicines (per strip/bottle)', kind: 'goods', rate: 120 },
          { name: 'Health & wellness products', kind: 'goods', rate: 350 },
          { name: 'Monthly medicine supply', kind: 'goods', rate: 1500 },
        ] },
        { id: 'optical', name: 'Optical & eyewear store', items: [
          { name: 'Eyeglasses / lenses', kind: 'goods', rate: 1800 },
          { name: 'Eye test', kind: 'service', rate: 200 },
          { name: 'Contact lenses (pair)', kind: 'goods', rate: 900 },
        ] },
        { id: 'ayurvedic', name: 'Ayurvedic & herbal store', items: [
          { name: 'Herbal / ayurvedic products', kind: 'goods', rate: 350 },
          { name: 'Consultation (traditional wellness)', kind: 'service', rate: 300 },
          { name: 'Monthly wellness supply', kind: 'goods', rate: 1200 },
        ] },
        { id: 'hearing-care', name: 'Hearing care & assistive devices', items: [
          { name: 'Hearing aid', kind: 'goods', rate: 15000 },
          { name: 'Hearing test', kind: 'service', rate: 300 },
          { name: 'Device servicing', kind: 'service', rate: 500 },
        ] },
      ] },
      { id: 'therapy', name: 'Therapy & rehabilitation', leaves: [
        { id: 'physio', name: 'Physiotherapy & rehabilitation', items: [
          { name: 'Physiotherapy session', kind: 'service', rate: 800 },
          { name: 'Home visit session', kind: 'service', rate: 1500 },
          { name: 'Monthly therapy plan', kind: 'service', rate: 6000 },
        ] },
      ] },
    ],
  },
  {
    id: 'fitness', name: 'Fitness & Wellness',
    subs: [
      { id: 'fitness-centres', name: 'Fitness centres & trainers', leaves: [
        { id: 'gym', name: 'Gym & fitness centre', items: [
          { name: 'Monthly membership', kind: 'service', rate: 1500 },
          { name: 'Personal training (per session)', kind: 'service', rate: 800 },
          { name: 'Quarterly / annual plan', kind: 'service', rate: 4000 },
        ] },
        { id: 'yoga', name: 'Yoga & meditation classes', items: [
          { name: 'Group class (per session)', kind: 'service', rate: 300 },
          { name: 'Monthly yoga classes', kind: 'service', rate: 1200 },
          { name: 'Home / private session', kind: 'service', rate: 1200 },
        ] },
        { id: 'sports-coaching', name: 'Sports & dance fitness coaching', items: [
          { name: 'Coaching class (per session)', kind: 'service', rate: 400 },
          { name: 'Monthly coaching', kind: 'service', rate: 2500 },
          { name: 'Summer camp / workshop', kind: 'service', rate: 3000 },
        ] },
      ] },
      { id: 'nutrition', name: 'Diet & wellness consulting', leaves: [
        { id: 'diet', name: 'Dietician & nutrition services', items: [
          { name: 'Diet consultation', kind: 'service', rate: 1000 },
          { name: 'Monthly diet plan', kind: 'service', rate: 3500 },
          { name: 'Follow-up session', kind: 'service', rate: 600 },
        ] },
      ] },
    ],
  },
  {
    id: 'repair', name: 'Repair & Technical Services',
    subs: [
      { id: 'device-repair', name: 'Mobile, computer & electronics repair', leaves: [
        { id: 'mobile-laptop', name: 'Mobile & laptop repair', items: [
          { name: 'Screen replacement', kind: 'goods', rate: 4500 },
          { name: 'Battery replacement', kind: 'goods', rate: 2500 },
          { name: 'Software service / formatting', kind: 'service', rate: 800 },
          { name: 'Professional service — diagnosis & repair', kind: 'service', rate: 500 },
          { name: 'Data recovery service', kind: 'service', rate: 2000 },
          { name: 'Accessory / charger', kind: 'goods', rate: 500 },
        ] },
        { id: 'tv-electronics', name: 'TV, audio & electronics repair', items: [
          { name: 'TV repair service', kind: 'service', rate: 1200 },
          { name: 'Spare part replacement', kind: 'goods', rate: 1500 },
          { name: 'Installation & setup', kind: 'service', rate: 600 },
        ] },
        { id: 'cctv-computer', name: 'CCTV, networking & computer services', items: [
          { name: 'CCTV installation (per camera)', kind: 'service', rate: 1200 },
          { name: 'Networking / WiFi setup', kind: 'service', rate: 800 },
          { name: 'Annual maintenance contract', kind: 'service', rate: 4000 },
        ] },
      ] },
      { id: 'appliance-repair', name: 'Home appliance repair & service', leaves: [
        { id: 'ac-service', name: 'AC & cooling service', items: [
          { name: 'AC service (per unit)', kind: 'service', rate: 800 },
          { name: 'AC gas filling', kind: 'service', rate: 2500 },
          { name: 'AC installation / uninstallation', kind: 'service', rate: 1200 },
          { name: 'Cooler repair', kind: 'service', rate: 500 },
        ] },
        { id: 'appliance', name: 'Fridge, washing machine & kitchen appliances', items: [
          { name: 'Washing machine repair', kind: 'service', rate: 900 },
          { name: 'Fridge repair', kind: 'service', rate: 1000 },
          { name: 'Microwave / oven repair', kind: 'service', rate: 700 },
          { name: 'Spare part replacement', kind: 'goods', rate: 1200 },
        ] },
        { id: 'ro-geyser', name: 'Water purifier (RO) & geyser service', items: [
          { name: 'RO service / filter change', kind: 'service', rate: 600 },
          { name: 'Geyser repair', kind: 'service', rate: 500 },
          { name: 'Installation', kind: 'service', rate: 400 },
        ] },
      ] },
      { id: 'home-utility', name: 'Electrical, plumbing & carpentry', leaves: [
        { id: 'electrician', name: 'Electrical work', items: [
          { name: 'Fan repair / replacement', kind: 'service', rate: 400 },
          { name: 'Wiring & switch work', kind: 'service', rate: 800 },
          { name: 'Inverter / battery service', kind: 'service', rate: 1200 },
          { name: 'Light / fitting installation', kind: 'service', rate: 250 },
        ] },
        { id: 'plumber', name: 'Plumbing work', items: [
          { name: 'Tap / faucet replacement', kind: 'service', rate: 350 },
          { name: 'Leak repair', kind: 'service', rate: 400 },
          { name: 'Motor / pump repair', kind: 'service', rate: 900 },
          { name: 'Bathroom fitting installation', kind: 'service', rate: 1500 },
        ] },
        { id: 'carpenter', name: 'Carpentry & furniture work', items: [
          { name: 'Furniture repair', kind: 'service', rate: 800 },
          { name: 'Custom furniture work', kind: 'service', rate: 5000 },
          { name: 'Door / window repair', kind: 'service', rate: 600 },
          { name: 'Polishing / finishing', kind: 'service', rate: 1200 },
        ] },
      ] },
      { id: 'specialty-repair', name: 'Specialised repair services', leaves: [
        { id: 'watch-jewel', name: 'Watch & jewellery repair', items: [
          { name: 'Watch battery replacement', kind: 'goods', rate: 250 },
          { name: 'Strap replacement', kind: 'goods', rate: 400 },
          { name: 'Watch servicing', kind: 'service', rate: 1200 },
          { name: 'Jewellery repair & polishing', kind: 'service', rate: 800 },
        ] },
        { id: 'cobbler', name: 'Shoe & bag repair (cobbler)', items: [
          { name: 'Sole / heel repair', kind: 'service', rate: 150 },
          { name: 'Stitching / zip replacement', kind: 'service', rate: 120 },
          { name: 'Polish & shine service', kind: 'service', rate: 60 },
        ] },
        { id: 'locksmith', name: 'Locksmith & key services', items: [
          { name: 'Duplicate key', kind: 'service', rate: 150 },
          { name: 'Lock repair / replacement', kind: 'service', rate: 500 },
          { name: 'Emergency door opening', kind: 'service', rate: 800 },
        ] },
        { id: 'sewing-repair', name: 'Sewing machine & equipment repair', items: [
          { name: 'Sewing machine servicing', kind: 'service', rate: 500 },
          { name: 'Motor / pedal repair', kind: 'service', rate: 600 },
          { name: 'Spare parts', kind: 'goods', rate: 350 },
        ] },
        { id: 'solar-generator', name: 'Solar, inverter & generator services', items: [
          { name: 'Solar panel installation (per kW)', kind: 'service', rate: 60000 },
          { name: 'Inverter / battery servicing', kind: 'service', rate: 1200 },
          { name: 'Generator servicing', kind: 'service', rate: 1500 },
        ] },
      ] },
    ],
  },
  {
    id: 'auto', name: 'Automobile & Two-Wheeler Services',
    subs: [
      { id: 'tyre', name: 'Tyre services', leaves: [
        { id: 'tyre-shop', name: 'Tyre sales & service', items: [
          { name: 'Puncture repair (per tyre)', kind: 'service', rate: 100 },
          { name: 'Tyre replacement (per tyre)', kind: 'goods', rate: 3500 },
          { name: 'Tube replacement', kind: 'goods', rate: 450 },
          { name: 'Wheel balancing', kind: 'service', rate: 400 },
          { name: 'Wheel alignment', kind: 'service', rate: 600 },
          { name: 'Nitrogen filling', kind: 'service', rate: 150 },
        ] },
      ] },
      { id: 'two-wheeler', name: 'Two-wheeler & cycle services', leaves: [
        { id: 'bike-service', name: 'Bike & scooter servicing', items: [
          { name: 'Two-wheeler servicing', kind: 'service', rate: 700 },
          { name: 'Oil change', kind: 'service', rate: 400 },
          { name: 'Brake / cable service', kind: 'service', rate: 350 },
          { name: 'Washing & polishing', kind: 'service', rate: 150 },
        ] },
        { id: 'cycle-repair', name: 'Cycle repair & sales', items: [
          { name: 'Cycle servicing', kind: 'service', rate: 250 },
          { name: 'Cycle / spare parts', kind: 'goods', rate: 500 },
          { name: 'Puncture repair', kind: 'service', rate: 50 },
        ] },
      ] },
      { id: 'car-care', name: 'Car workshop & care', leaves: [
        { id: 'auto-service', name: 'Car servicing & repair', items: [
          { name: 'Periodic car servicing', kind: 'service', rate: 3500 },
          { name: 'Engine repair work', kind: 'service', rate: 5000 },
          { name: 'Denting & painting (per panel)', kind: 'service', rate: 2500 },
          { name: 'Battery replacement', kind: 'goods', rate: 4500 },
        ] },
        { id: 'car-wash', name: 'Car wash, detailing & accessories', items: [
          { name: 'Car wash & detailing', kind: 'service', rate: 800 },
          { name: 'Interior cleaning / spa', kind: 'service', rate: 1500 },
          { name: 'Car accessories fitting', kind: 'service', rate: 600 },
        ] },
        { id: 'auto-consult', name: 'Driving school & vehicle documentation', items: [
          { name: 'Driving lessons (per session)', kind: 'service', rate: 600 },
          { name: 'Licence / registration assistance', kind: 'service', rate: 800 },
          { name: 'Insurance assistance', kind: 'service', rate: 500 },
        ] },
      ] },
    ],
  },
  {
    id: 'textiles', name: 'Clothing, Textiles & Laundry',
    subs: [
      { id: 'tailoring', name: 'Tailoring & stitching', leaves: [
        { id: 'tailor', name: 'Tailor shop — stitching & alterations', items: [
          { name: 'Blouse stitching', kind: 'service', rate: 450 },
          { name: 'Suit / kurti stitching', kind: 'service', rate: 900 },
          { name: 'Trouser / shirt stitching', kind: 'service', rate: 700 },
          { name: 'Alteration / mending', kind: 'service', rate: 100 },
        ] },
        { id: 'boutique', name: 'Boutique & fashion design', items: [
          { name: 'Designer outfit (per piece)', kind: 'service', rate: 3500 },
          { name: 'Bridal / occasion outfit', kind: 'service', rate: 15000 },
          { name: 'Fabric + stitching combo', kind: 'service', rate: 2500 },
        ] },
        { id: 'embroidery', name: 'Embroidery & embellishment work', items: [
          { name: 'Embroidery work (per piece)', kind: 'service', rate: 500 },
          { name: 'Sequin / patch work', kind: 'service', rate: 350 },
          { name: 'Bulk embroidery order', kind: 'service', rate: 4000 },
        ] },
      ] },
      { id: 'laundry', name: 'Laundry, ironing & dry cleaning', leaves: [
        { id: 'laundry-services', name: 'Laundry & dry cleaning', items: [
          { name: 'Ironing (per cloth)', kind: 'service', rate: 15 },
          { name: 'Wash & fold (per kg)', kind: 'service', rate: 80 },
          { name: 'Dry cleaning (per cloth)', kind: 'service', rate: 150 },
          { name: 'Monthly laundry plan', kind: 'service', rate: 1500 },
        ] },
        { id: 'dyeing', name: 'Dyeing & fabric finishing', items: [
          { name: 'Cloth dyeing (per metre)', kind: 'service', rate: 60 },
          { name: 'Fabric finishing / starching', kind: 'service', rate: 40 },
        ] },
      ] },
    ],
  },
  {
    id: 'home-services', name: 'Home & Household Services',
    subs: [
      { id: 'cleaning', name: 'Cleaning & maintenance', leaves: [
        { id: 'cleaning-services', name: 'Home & office cleaning', items: [
          { name: 'House deep cleaning', kind: 'service', rate: 3500 },
          { name: 'Sofa / carpet cleaning', kind: 'service', rate: 1200 },
          { name: 'Bathroom deep cleaning', kind: 'service', rate: 900 },
          { name: 'Monthly cleaning contract', kind: 'service', rate: 4000 },
        ] },
        { id: 'tank-cleaning', name: 'Water tank & terrace cleaning', items: [
          { name: 'Water tank cleaning', kind: 'service', rate: 1200 },
          { name: 'Terrace / driveway cleaning', kind: 'service', rate: 1500 },
        ] },
        { id: 'pest-control', name: 'Pest control services', items: [
          { name: 'General pest control', kind: 'service', rate: 1500 },
          { name: 'Termite treatment', kind: 'service', rate: 5000 },
          { name: 'Mosquito treatment', kind: 'service', rate: 1200 },
        ] },
      ] },
      { id: 'home-improvement', name: 'Home improvement & interiors', leaves: [
        { id: 'interior', name: 'Interior design & modular work', items: [
          { name: 'Interior design consultation', kind: 'service', rate: 2000 },
          { name: 'Modular kitchen work', kind: 'service', rate: 80000 },
          { name: 'Wardrobe / storage work', kind: 'service', rate: 25000 },
        ] },
        { id: 'renovation', name: 'Renovation & repair contractor', items: [
          { name: 'Renovation work (per room)', kind: 'service', rate: 25000 },
          { name: 'Small repair job', kind: 'service', rate: 1500 },
          { name: 'Monthly maintenance contract', kind: 'service', rate: 5000 },
        ] },
        { id: 'gardening', name: 'Gardening & plant care', items: [
          { name: 'Garden maintenance (per visit)', kind: 'service', rate: 500 },
          { name: 'Plant & pot supplies', kind: 'goods', rate: 350 },
          { name: 'Landscaping work', kind: 'service', rate: 8000 },
        ] },
      ] },
      { id: 'household-help', name: 'Household support services', leaves: [
        { id: 'domestic-help', name: 'Domestic help & cook placement', items: [
          { name: 'Placement service (one-time)', kind: 'service', rate: 3000 },
          { name: 'Monthly cook service', kind: 'service', rate: 8000 },
          { name: 'Monthly maid service', kind: 'service', rate: 6000 },
        ] },
        { id: 'cook-services', name: 'Home cooks & meal helpers', items: [
          { name: 'Per-visit cooking service', kind: 'service', rate: 400 },
          { name: 'Monthly cooking service', kind: 'service', rate: 9000 },
          { name: 'Party cooking at home', kind: 'service', rate: 2500 },
        ] },
      ] },
    ],
  },
  {
    id: 'construction', name: 'Construction & Skilled Trades',
    subs: [
      { id: 'civil', name: 'Civil work & contracting', leaves: [
        { id: 'mason-contractor', name: 'Mason & construction contractor', items: [
          { name: 'Masonry work (per sq ft)', kind: 'service', rate: 45 },
          { name: 'Construction contract (per sq ft)', kind: 'service', rate: 1600 },
          { name: 'Renovation / repair work', kind: 'service', rate: 5000 },
        ] },
        { id: 'painting-contractor', name: 'Painting & waterproofing contractor', items: [
          { name: 'Interior painting (per sq ft)', kind: 'service', rate: 18 },
          { name: 'Exterior painting (per sq ft)', kind: 'service', rate: 22 },
          { name: 'Waterproofing work (per sq ft)', kind: 'service', rate: 90 },
          { name: 'Wood polish / French polish', kind: 'service', rate: 35 },
        ] },
        { id: 'borewell', name: 'Borewell & water works', items: [
          { name: 'Borewell drilling (per ft)', kind: 'service', rate: 80 },
          { name: 'Water tank installation', kind: 'service', rate: 2500 },
          { name: 'Water supply tanker (per trip)', kind: 'service', rate: 1200 },
        ] },
      ] },
      { id: 'finishing', name: 'Finishing & fabrication', leaves: [
        { id: 'tiles-flooring', name: 'Tiles, marble & flooring work', items: [
          { name: 'Tile laying (per sq ft)', kind: 'service', rate: 35 },
          { name: 'Marble / granite fitting (per sq ft)', kind: 'service', rate: 90 },
          { name: 'Flooring work (per sq ft)', kind: 'service', rate: 60 },
        ] },
        { id: 'false-ceiling', name: 'False ceiling & POP work', items: [
          { name: 'False ceiling (per sq ft)', kind: 'service', rate: 75 },
          { name: 'POP / gypsum work', kind: 'service', rate: 40 },
        ] },
        { id: 'welding-fab', name: 'Welding & metal fabrication', items: [
          { name: 'Welding work (per job)', kind: 'service', rate: 800 },
          { name: 'Grill / gate fabrication', kind: 'service', rate: 6000 },
          { name: 'Shed / structure work', kind: 'service', rate: 25000 },
        ] },
        { id: 'aluminium-glass', name: 'Aluminium, UPVC & glass work', items: [
          { name: 'Aluminium / UPVC window (per sq ft)', kind: 'service', rate: 450 },
          { name: 'Glass fitting / mirror work', kind: 'service', rate: 1200 },
          { name: 'Shower enclosure / partition', kind: 'service', rate: 8000 },
        ] },
      ] },
    ],
  },
  {
    id: 'education', name: 'Education & Training',
    subs: [
      { id: 'academics', name: 'Academic coaching & tuition', leaves: [
        { id: 'tuition', name: 'Tuition & coaching classes', items: [
          { name: 'Monthly tuition (per subject)', kind: 'service', rate: 2000 },
          { name: 'Exam preparation classes', kind: 'service', rate: 3000 },
          { name: 'Single class / demo', kind: 'service', rate: 300 },
          { name: 'Home tuition visit', kind: 'service', rate: 800 },
        ] },
        { id: 'competitive', name: 'Competitive exam coaching', items: [
          { name: 'Course fee (per module)', kind: 'service', rate: 12000 },
          { name: 'Test series', kind: 'service', rate: 2000 },
          { name: 'Crash course', kind: 'service', rate: 6000 },
        ] },
      ] },
      { id: 'skills', name: 'Skill & professional training', leaves: [
        { id: 'computer-classes', name: 'Computer & digital skills training', items: [
          { name: 'Computer course (per month)', kind: 'service', rate: 2500 },
          { name: 'Typing / data entry training', kind: 'service', rate: 1500 },
          { name: 'Single workshop', kind: 'service', rate: 500 },
        ] },
        { id: 'language', name: 'Language & communication classes', items: [
          { name: 'Spoken English classes (monthly)', kind: 'service', rate: 2000 },
          { name: 'Private language tuition', kind: 'service', rate: 2500 },
        ] },
        { id: 'vocational', name: 'Vocational & craft training', items: [
          { name: 'Beauty / tailoring course', kind: 'service', rate: 6000 },
          { name: 'Certificate workshop', kind: 'service', rate: 3500 },
          { name: 'Apprenticeship / training fee', kind: 'service', rate: 2500 },
        ] },
      ] },
      { id: 'creative-classes', name: 'Music, dance & art education', leaves: [
        { id: 'music-dance', name: 'Music & dance classes', items: [
          { name: 'Monthly classes', kind: 'service', rate: 2500 },
          { name: 'Per-session class', kind: 'service', rate: 500 },
          { name: 'Stage preparation coaching', kind: 'service', rate: 3000 },
        ] },
        { id: 'art-craft', name: 'Art, craft & hobby classes', items: [
          { name: 'Monthly hobby classes', kind: 'service', rate: 1800 },
          { name: 'Art workshop', kind: 'service', rate: 800 },
          { name: 'Custom art commission', kind: 'service', rate: 1500 },
        ] },
      ] },
    ],
  },
  {
    id: 'professional', name: 'Professional & Business Services',
    subs: [
      { id: 'business-support', name: 'Accounting, legal & compliance', leaves: [
        { id: 'accounting', name: 'Accounting & bookkeeping services', items: [
          { name: 'Monthly bookkeeping', kind: 'service', rate: 2500 },
          { name: 'Return filing assistance', kind: 'service', rate: 1500 },
          { name: 'Payroll processing', kind: 'service', rate: 3000 },
        ] },
        { id: 'legal', name: 'Legal documentation & notary', items: [
          { name: 'Agreement / affidavit drafting', kind: 'service', rate: 1500 },
          { name: 'Notary / attestation service', kind: 'service', rate: 200 },
          { name: 'Consultation (per hour)', kind: 'service', rate: 1000 },
        ] },
        { id: 'documentation', name: 'Documentation & internet services', items: [
          { name: 'Typing / data entry (per page)', kind: 'service', rate: 20 },
          { name: 'Printing / photocopy (per page)', kind: 'service', rate: 5 },
          { name: 'Online form filling assistance', kind: 'service', rate: 100 },
          { name: 'Binding / lamination', kind: 'service', rate: 50 },
        ] },
      ] },
      { id: 'property-finance', name: 'Property, insurance & finance', leaves: [
        { id: 'real-estate', name: 'Property dealer & real estate agency', items: [
          { name: 'Property site visit & deal', kind: 'service', rate: 25000 },
          { name: 'Rental agreement service', kind: 'service', rate: 1500 },
          { name: 'Property management (monthly)', kind: 'service', rate: 3000 },
        ] },
        { id: 'insurance', name: 'Insurance & financial services', items: [
          { name: 'Policy consultation & issuance', kind: 'service', rate: 500 },
          { name: 'Claim assistance', kind: 'service', rate: 1500 },
          { name: 'Investment consultation', kind: 'service', rate: 1000 },
        ] },
        { id: 'loan-assist', name: 'Loan & credit assistance', items: [
          { name: 'Loan application assistance', kind: 'service', rate: 2000 },
          { name: 'Documentation support', kind: 'service', rate: 800 },
        ] },
      ] },
      { id: 'creative-media', name: 'Design, media & technology', leaves: [
        { id: 'photo-video', name: 'Photography & videography', items: [
          { name: 'Event coverage (per day)', kind: 'service', rate: 8000 },
          { name: 'Passport / ID photos', kind: 'service', rate: 150 },
          { name: 'Product photography', kind: 'service', rate: 2500 },
          { name: 'Video editing', kind: 'service', rate: 3000 },
        ] },
        { id: 'printing-signage', name: 'Printing, DTP & signage', items: [
          { name: 'Visiting cards / flex printing', kind: 'service', rate: 500 },
          { name: 'Hoarding / signage board', kind: 'service', rate: 3000 },
          { name: 'Offset printing (per 1000)', kind: 'service', rate: 1500 },
        ] },
        { id: 'digital-services', name: 'Digital marketing & internet services', items: [
          { name: 'Social media management (monthly)', kind: 'service', rate: 5000 },
          { name: 'Website design & maintenance', kind: 'service', rate: 15000 },
          { name: 'Software / app development', kind: 'service', rate: 25000 },
        ] },
      ] },
      { id: 'travel-hr', name: 'Travel, HR & facility services', leaves: [
        { id: 'travel', name: 'Travel & ticketing services', items: [
          { name: 'Flight / train ticket booking', kind: 'service', rate: 200 },
          { name: 'Tour package', kind: 'service', rate: 15000 },
          { name: 'Visa / passport assistance', kind: 'service', rate: 2500 },
        ] },
        { id: 'hr-placement', name: 'Placement & staffing agency', items: [
          { name: 'Placement service (per candidate)', kind: 'service', rate: 5000 },
          { name: 'Staffing supply (monthly)', kind: 'service', rate: 12000 },
        ] },
        { id: 'security-facility', name: 'Security & facility management', items: [
          { name: 'Security guard (per month)', kind: 'service', rate: 12000 },
          { name: 'Housekeeping service (per month)', kind: 'service', rate: 9000 },
          { name: 'Annual maintenance contract', kind: 'service', rate: 6000 },
        ] },
      ] },
    ],
  },
  {
    id: 'events', name: 'Events & Ceremonies',
    subs: [
      { id: 'event-services', name: 'Event planning & decoration', leaves: [
        { id: 'event-planner', name: 'Event planning & management', items: [
          { name: 'Event management (per event)', kind: 'service', rate: 25000 },
          { name: 'Birthday / small party package', kind: 'service', rate: 8000 },
          { name: 'Corporate event management', kind: 'service', rate: 40000 },
        ] },
        { id: 'tent-decor', name: 'Tent house & decoration', items: [
          { name: 'Tent / canopy setup (per day)', kind: 'service', rate: 5000 },
          { name: 'Stage & seating decoration', kind: 'service', rate: 8000 },
          { name: 'Light & flower decoration', kind: 'service', rate: 6000 },
        ] },
        { id: 'sound-dj', name: 'DJ, sound & light services', items: [
          { name: 'DJ / sound system (per event)', kind: 'service', rate: 6000 },
          { name: 'Lighting setup', kind: 'service', rate: 4000 },
          { name: 'Live sound operator', kind: 'service', rate: 2500 },
        ] },
      ] },
      { id: 'ceremony', name: 'Wedding & ceremony services', leaves: [
        { id: 'wedding-services', name: 'Wedding services', items: [
          { name: 'Wedding planning package', kind: 'service', rate: 75000 },
          { name: 'Band / baraat services', kind: 'service', rate: 8000 },
          { name: 'Haldi / sangeet decoration', kind: 'service', rate: 10000 },
        ] },
        { id: 'invites-cards', name: 'Invitation cards & printing', items: [
          { name: 'Wedding invitation cards (per 100)', kind: 'goods', rate: 3000 },
          { name: 'Digital invitation design', kind: 'service', rate: 1500 },
        ] },
      ] },
    ],
  },
  {
    id: 'transport', name: 'Transport & Logistics',
    subs: [
      { id: 'passenger', name: 'Passenger transport', leaves: [
        { id: 'taxi-auto', name: 'Taxi, auto & e-rickshaw service', items: [
          { name: 'Per trip / local drop', kind: 'service', rate: 250 },
          { name: 'Outstation trip (per day)', kind: 'service', rate: 2500 },
          { name: 'Airport / station transfer', kind: 'service', rate: 800 },
          { name: 'Monthly contract', kind: 'service', rate: 12000 },
        ] },
        { id: 'school-transport', name: 'School & staff transport', items: [
          { name: 'Monthly student transport', kind: 'service', rate: 2500 },
          { name: 'Staff pickup service (monthly)', kind: 'service', rate: 4000 },
        ] },
      ] },
      { id: 'goods', name: 'Goods transport & delivery', leaves: [
        { id: 'tempo-transport', name: 'Tempo & goods transport', items: [
          { name: 'Local goods delivery (per trip)', kind: 'service', rate: 800 },
          { name: 'Intercity transport (per trip)', kind: 'service', rate: 3500 },
          { name: 'Monthly transport contract', kind: 'service', rate: 10000 },
        ] },
        { id: 'delivery', name: 'Delivery & courier services', items: [
          { name: 'Local delivery (per trip)', kind: 'service', rate: 100 },
          { name: 'Parcel / courier booking', kind: 'service', rate: 250 },
          { name: 'Monthly delivery contract', kind: 'service', rate: 6000 },
        ] },
        { id: 'movers', name: 'Packers & movers', items: [
          { name: 'Local house shifting', kind: 'service', rate: 8000 },
          { name: 'Office shifting', kind: 'service', rate: 15000 },
          { name: 'Packing & handling service', kind: 'service', rate: 2500 },
        ] },
      ] },
    ],
  },
  {
    id: 'agriculture', name: 'Agriculture & Farming',
    subs: [
      { id: 'farm-inputs', name: 'Farm inputs & equipment', leaves: [
        { id: 'seeds-fertilizers', name: 'Seeds, fertilizers & farm supplies', items: [
          { name: 'Seeds (per kg/packet)', kind: 'goods', rate: 250 },
          { name: 'Fertilizer / manure (per bag)', kind: 'goods', rate: 500 },
          { name: 'Pesticide / plant care', kind: 'goods', rate: 400 },
          { name: 'Farming tools & supplies', kind: 'goods', rate: 800 },
        ] },
        { id: 'farm-equipment', name: 'Farm equipment sales & service', items: [
          { name: 'Tractor / implement servicing', kind: 'service', rate: 2500 },
          { name: 'Pump / irrigation repair', kind: 'service', rate: 1200 },
          { name: 'Equipment hire (per day)', kind: 'service', rate: 2000 },
        ] },
      ] },
      { id: 'farm-produce', name: 'Farm produce & livestock', leaves: [
        { id: 'farm-fresh', name: 'Farm produce sales', items: [
          { name: 'Fresh produce (per kg)', kind: 'goods', rate: 40 },
          { name: 'Bulk order (per quintal)', kind: 'goods', rate: 3500 },
          { name: 'Farm-to-home delivery', kind: 'service', rate: 50 },
        ] },
        { id: 'poultry-dairy', name: 'Poultry & dairy farming', items: [
          { name: 'Eggs (per tray)', kind: 'goods', rate: 180 },
          { name: 'Milk (per litre)', kind: 'goods', rate: 65 },
          { name: 'Poultry / livestock sale', kind: 'goods', rate: 800 },
        ] },
        { id: 'veterinary', name: 'Veterinary & animal care', items: [
          { name: 'Animal check-up / treatment', kind: 'service', rate: 500 },
          { name: 'Vaccination service', kind: 'service', rate: 350 },
          { name: 'Animal feed & supplies', kind: 'goods', rate: 700 },
        ] },
        { id: 'nursery', name: 'Plant nursery & floriculture', items: [
          { name: 'Plants & saplings', kind: 'goods', rate: 150 },
          { name: 'Pots & garden supplies', kind: 'goods', rate: 350 },
          { name: 'Garden setup service', kind: 'service', rate: 3000 },
        ] },
      ] },
    ],
  },
  {
    id: 'traditional', name: 'Traditional & Community Services',
    subs: [
      { id: 'ceremony-services', name: 'Puja & ceremony services', leaves: [
        { id: 'puja', name: 'Puja & religious ceremony services', items: [
          { name: 'Puja ceremony service', kind: 'service', rate: 2100 },
          { name: 'Griha pravesh / occasion puja', kind: 'service', rate: 5100 },
          { name: 'Puja samagri supplies', kind: 'goods', rate: 500 },
        ] },
        { id: 'jyotish', name: 'Astrology & traditional guidance', items: [
          { name: 'Kundli / horoscope consultation', kind: 'service', rate: 500 },
          { name: 'Detailed life reading', kind: 'service', rate: 1500 },
          { name: 'Vastu consultation', kind: 'service', rate: 2500 },
        ] },
      ] },
      { id: 'heritage-crafts', name: 'Heritage crafts & community work', leaves: [
        { id: 'handicraft', name: 'Traditional handicraft & artisan work', items: [
          { name: 'Handmade product', kind: 'goods', rate: 600 },
          { name: 'Custom craft order', kind: 'service', rate: 2500 },
          { name: 'Workshop / demonstration', kind: 'service', rate: 1500 },
        ] },
        { id: 'community', name: 'Community & social services', items: [
          { name: 'Community service fee', kind: 'service', rate: 500 },
          { name: 'Training / awareness session', kind: 'service', rate: 1000 },
        ] },
      ] },
    ],
  },
  {
    id: 'other', name: 'Other business / mixed services',
    subs: [
      { id: 'other-mixed', name: 'Not listed above', leaves: [
        { id: 'custom', name: 'I will add my own items', items: [] },
      ] },
    ],
  },
];

/** Flatten helpers for UI code. */
window.PB_TYPES_FIND = {
  category(id) { return window.PB_BUSINESS_TYPES.find((c) => c.id === id); },
  sub(catId, subId) { return this.category(catId)?.subs.find((s) => s.id === subId); },
  leaf(catId, subId, leafId) { return this.sub(catId, subId)?.leaves.find((l) => l.id === leafId); },
  items(catId, subId, leafId) { return this.leaf(catId, subId, leafId)?.items || []; },
};

/**
 * Wire three <select> elements as category → sub-category → specialisation.
 * Returns { get() } giving the current selection with a human label.
 */
window.PB_TYPES_FILL = function (catSel, subSel, leafSel) {
  const fillCat = () => {
    catSel.innerHTML = window.PB_BUSINESS_TYPES
      .map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
  };
  const fillSub = () => {
    const cat = window.PB_TYPES_FIND.category(catSel.value);
    subSel.innerHTML = (cat?.subs || []).map((s) => `<option value="${s.id}">${s.name}</option>`).join('');
  };
  const fillLeaf = () => {
    const sub = window.PB_TYPES_FIND.sub(catSel.value, subSel.value);
    leafSel.innerHTML = (sub?.leaves || []).map((l) => `<option value="${l.id}">${l.name}</option>`).join('');
  };
  fillCat(); fillSub(); fillLeaf();
  catSel.addEventListener('change', () => { fillSub(); fillLeaf(); });
  subSel.addEventListener('change', fillLeaf);
  return {
    get() {
      const cat = window.PB_TYPES_FIND.category(catSel.value);
      const sub = window.PB_TYPES_FIND.sub(catSel.value, subSel.value);
      const leaf = window.PB_TYPES_FIND.leaf(catSel.value, subSel.value, leafSel.value);
      return {
        catId: catSel.value, subId: subSel.value, leafId: leafSel.value,
        label: [cat?.name, sub?.name, leaf?.name].filter(Boolean).join(' · '),
      };
    },
  };
};
