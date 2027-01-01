// The starting master inventory. Used once, the first time the site is opened
// in a browser. Every item starts as "Not checked" with no reserve recorded.
(function (root) {
  'use strict';
  root.STARTER_LIST = {
    weekly: [
      'Milk', 'Eggs', 'Red bell peppers', 'Green bell peppers', 'Fresh tomatoes',
      'Tangerines', 'Bananas', 'Bread', 'Sardines',
    ],
    fortnightly: [
      'Butter for bread', 'Zobo juice', 'Carrots', 'Scotch bonnet peppers',
      'Long red hot chillies', 'Fresh garlic', 'Fresh ginger', 'Red onions',
      'White onions', 'Raw chicken', 'Frozen cut vegetables', 'Frozen stews',
      'Cornflakes', 'Muesli', 'Milo Crunch', 'Rapeseed oil', 'Vanilla essence',
      'Italian seasoning', 'Basil', 'Oregano', 'Thyme', 'Curry powder',
      'Whole black pepper', 'Ground black pepper', 'Hot chilli flakes',
      'Cayenne pepper', 'Regular paprika', 'Smoked paprika', 'Garlic powder',
      'Onion powder', 'Ground cinnamon', 'Cinnamon sticks', 'Cardamom',
      'Star anise', 'Cloves', 'Dishwashing liquid', 'Dishwasher detergent',
      'Kitchen paper towels', 'Regular household tissues', 'Small dustbin bags',
      'Large dustbin bags', 'Laundry detergent',
    ],
    monthly: [
      'Rice', 'Macaroni', 'Spaghetti', 'Fusilli', 'Black-eyed beans', 'Couscous',
      'Indomie', 'Ground crayfish', 'Prawn crayfish', 'Dried raisins', 'Honey',
      'Nutella', 'Peanut butter', 'Maple syrup', 'Flour', 'Baking powder',
      'Baking soda', 'Cocoa powder', 'Cornflour', 'Olive oil', 'Palm oil',
      'Sugar', 'Salt', 'Maggi cubes', 'Kikkoman reduced-salt soy sauce',
      'Light soy sauce', 'Dark soy sauce', 'Oyster sauce', 'Hoisin sauce',
      'Sweet chilli sauce', 'Miso paste', 'Regular vinegar', 'Sushi vinegar',
      'Mayonnaise', 'Ketchup', 'Barbecue sauce', 'Sriracha hot chilli mayo',
      'Smoky Sriracha hot chilli sauce', 'Mustard', 'Coffee', 'Lipton tea',
      'Chamomile tea', 'Other black tea', 'Dishwashing sponges',
      'Microfibre cleaning cloths', 'Small Ziploc bags', 'Medium Ziploc bags',
      'Large Ziploc bags', 'Cling film', 'Aluminium foil', 'Parchment paper',
      'Vaseline body lotion', 'Beard oil', 'Soulmate hair cream', 'Deodorant',
      'Perfume', 'Vaseline petroleum jelly', 'Vaseline lip balm', 'Baby wipes',
      'Bathing soap', 'Shower gel', 'Face wash', 'Toothpaste', 'Toothbrushes',
      'Hand wash', 'Air freshener',
    ],
    prn: [
      'Condensed milk', 'Butter for baking', 'Cooking yoghurt', 'Heavy cream',
      'Whipped cream', 'Mozzarella cheese', 'Parmesan cheese', 'Cheddar cheese',
      'Cabbage', 'Lettuce', 'Green onions', 'Yam', 'Plantains', 'Lemon', 'Pears',
      'Meat', 'Minced meat', 'Garri', 'Garin dan wake', 'Raw egusi', 'Pap powder',
      'Dried bitterleaf', 'Suya spice', 'Yaji', 'Icing sugar', 'Marshmallows',
      'Tomato paste', 'Coriander', 'Cumin', 'Ginger powder', 'Turmeric powder',
      'Nutmeg', 'Plastic spoons', 'Plastic forks', 'Paper plates',
      'Stain remover for white clothes', 'Stain remover for coloured clothes',
    ],
  };

  // Items added after the site was first published. Each is added once to lists
  // already saved in a browser. Never reuse or change a key.
  root.LATER_ITEMS = [
    { key: 'activated-charcoal', name: 'Activated charcoal', cycle: null },
  ];

  // Which category each known item belongs to. Also used for saved items that
  // don't have a category yet, matched by name. Anything else is "Other".
  root.STARTER_CATEGORIES = {
    produce: [
      'Red bell peppers', 'Green bell peppers', 'Fresh tomatoes', 'Tangerines', 'Bananas',
      'Carrots', 'Scotch bonnet peppers', 'Long red hot chillies', 'Fresh garlic', 'Fresh ginger',
      'Red onions', 'White onions', 'Green onions', 'Cabbage', 'Lettuce', 'Lemon', 'Pears',
    ],
    protein: ['Raw chicken', 'Meat', 'Minced meat', 'Sardines', 'Ground pepper fish'],
    frozen: ['Frozen cut vegetables', 'Frozen stews', 'Vanilla ice cream'],
    staples: [
      'Rice', 'Macaroni', 'Spaghetti', 'Fusilli', 'Couscous', 'Indomie', 'Black-eyed beans',
      'Yam', 'Plantains', 'Garri', 'Garin dan wake', 'Raw egusi', 'Dried bitterleaf',
    ],
    breakfast: [
      'Bread', 'Butter for bread', 'Cornflakes', 'Muesli', 'Milo Crunch', 'Pap powder',
      'Honey', 'Nutella', 'Peanut butter', 'Maple syrup',
    ],
    dairy: [
      'Milk', 'Eggs', 'Condensed milk', 'Cooking yoghurt', 'Heavy cream', 'Whipped cream',
      'Mozzarella cheese', 'Parmesan cheese', 'Cheddar cheese',
    ],
    drinks: ['Zobo juice', 'Coffee', 'Lipton tea', 'Chamomile tea', 'Other black tea'],
    spices: [
      'Italian seasoning', 'Basil', 'Oregano', 'Thyme', 'Curry powder', 'Whole black pepper',
      'Ground black pepper', 'Hot chilli flakes', 'Cayenne pepper', 'Regular paprika',
      'Smoked paprika', 'Garlic powder', 'Onion powder', 'Ground cinnamon', 'Cinnamon sticks',
      'Cardamom', 'Star anise', 'Cloves', 'Coriander', 'Cumin', 'Ginger powder', 'Turmeric powder',
      'Nutmeg', 'Suya spice', 'Yaji', 'Salt', 'Maggi cubes', 'Ground crayfish', 'Prawn crayfish',
    ],
    sauces: [
      'Rapeseed oil', 'Olive oil', 'Palm oil', 'Kikkoman reduced-salt soy sauce', 'Light soy sauce',
      'Dark soy sauce', 'Oyster sauce', 'Hoisin sauce', 'Sweet chilli sauce', 'Miso paste',
      'Regular vinegar', 'Sushi vinegar', 'Mayonnaise', 'Ketchup', 'Barbecue sauce',
      'Sriracha hot chilli mayo', 'Smoky Sriracha hot chilli sauce', 'Mustard', 'Tomato paste',
    ],
    baking: [
      'Butter for baking', 'Flour', 'Baking powder', 'Baking soda', 'Cocoa powder', 'Cornflour',
      'Sugar', 'Icing sugar', 'Vanilla essence', 'Dried raisins', 'Marshmallows',
    ],
    household: [
      'Dishwashing liquid', 'Dishwasher detergent', 'Kitchen paper towels', 'Regular household tissues',
      'Small dustbin bags', 'Large dustbin bags', 'Small nylon bags', 'Large nylon bags',
      'Laundry detergent', 'Dishwashing sponges', 'Microfibre cleaning cloths', 'Small Ziploc bags',
      'Medium Ziploc bags', 'Large Ziploc bags', 'Cling film', 'Aluminium foil', 'Parchment paper',
      'Air freshener', 'Plastic spoons', 'Plastic forks', 'Paper plates',
      'Stain remover for white clothes', 'Stain remover for coloured clothes',
    ],
    toiletries: [
      'Vaseline body lotion', 'Beard oil', 'Soulmate hair cream', 'Deodorant', 'Perfume',
      'Vaseline petroleum jelly', 'Vaseline lip balm', 'Baby wipes', 'Bathing soap', 'Shower gel',
      'Face wash', 'Toothpaste', 'Toothbrushes', 'Hand wash',
      'Activated charcoal',
    ],
  };
})(globalThis);
