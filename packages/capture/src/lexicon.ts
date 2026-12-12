import type { ID } from '@clarity/shared';

/**
 * Everyday words → Clarity's default category ids, in order of preference. The first one that exists in the user's
 * list is used (Phase 10K: coffee → Coffee in older workspaces, Dining out in new ones); Capture never creates
 * categories. The user's own category names are matched first.
 */
export const CATEGORY_WORDS: ReadonlyArray<readonly [RegExp, ID, ...ID[]]> = [
  [/\b(?:electric(?:ity)?|water bill|utilities|utility|power bill|gas bill)\b/i, 'cat_utilities'],
  [/\b(?:pets?|vet|dog food|cat food)\b/i, 'cat_pets'],
  [/\b(?:groceries|grocery|food shopping|supermarket)\b/i, 'cat_groceries'],
  [/\b(?:coffee|latte|espresso|cappuccino|tea)\b/i, 'cat_coffee', 'cat_dining'],
  [/\b(?:lunch|dinner|breakfast|brunch|restaurant|takeout|take-out|take out|eating out|dining|food|pizza|drinks)\b/i, 'cat_dining'],
  [/\b(?:gas|fuel|petrol|diesel|fill(?:ed)?[- ]up)\b/i, 'cat_fuel', 'cat_transport'],
  [/\b(?:uber|lyft|taxi|cab|bus|train|subway|metro|parking|tolls?|transport(?:ation)?|ride)\b/i, 'cat_transport'],
  [/\b(?:rent|mortgage)\b/i, 'cat_housing'],
  [/\b(?:internet|phone bill|cell(?:phone)? bill|wifi|mobile plan)\b/i, 'cat_internet'],
  [/\b(?:insurance)\b/i, 'cat_insurance'],
  [/\b(?:subscription|streaming)\b/i, 'cat_subscriptions'],
  [/\b(?:loan|student loan|car payment|debt)\b/i, 'cat_loans'],
  [/\b(?:fees?|interest|late charge|overdraft)\b/i, 'cat_fees'],
  [/\b(?:doctor|dentist|medicine|medication|pharmacy|prescription|copay|health(?:care)?|medical)\b/i, 'cat_health'],
  [/\b(?:haircut|salon|barber|toiletries|personal care|cosmetics|makeup|skincare)\b/i, 'cat_personal'],
  [/\b(?:movies?|cinema|concert|tickets?|games?|entertainment|show)\b/i, 'cat_entertainment'],
  [/\b(?:flight|hotel|airbnb|travel|vacation|trip)\b/i, 'cat_travel'],
  [/\b(?:gifts?|present|birthday)\b/i, 'cat_gifts'],
  [/\b(?:clothes|clothing|shoes|shopping)\b/i, 'cat_shopping'],
  [/\b(?:tuition|books|course|school|class)\b/i, 'cat_education'],
  [/\b(?:daycare|childcare|babysitter|kids|diapers)\b/i, 'cat_kids'],
  // Phase 20b: the same everyday words in Spanish (checked after the English ones)
  ...([
    ['luz|electricidad|recibo de(?:l)? agua|recibo de luz|gas natural|servicios', 'cat_utilities'],
    ['mascotas?|veterinari[oa]|croquetas', 'cat_pets'],
    ['supermercado|s[uú]per|despensa|mandado|abarrotes|comestibles', 'cat_groceries'],
    ['caf[eé]|cafecito', 'cat_coffee', 'cat_dining'],
    ['comida|almuerzo|cena|desayuno|restaurante|tacos|antojitos|comer fuera|bebidas', 'cat_dining'],
    ['gasolina|combustible|di[eé]sel', 'cat_fuel', 'cat_transport'],
    ['taxi|cami[oó]n|autob[uú]s|metro|estacionamiento|peajes?|transporte|pasaje', 'cat_transport'],
    ['renta|alquiler|hipoteca', 'cat_housing'],
    ['internet|tel[eé]fono|celular|plan de datos', 'cat_internet'],
    ['seguros?', 'cat_insurance'],
    ['suscripci[oó]n|suscripciones', 'cat_subscriptions'],
    ['pr[eé]stamos?|deudas?|pago del (?:auto|coche|carro)', 'cat_loans'],
    ['comisi[oó]n|comisiones|intereses|recargo', 'cat_fees'],
    ['farmacia|medicinas?|medicamentos?|doctor|m[eé]dico|dentista|consulta|salud', 'cat_health'],
    ['corte de pelo|peluquer[ií]a|barber[ií]a|cuidado personal|cosm[eé]ticos|maquillaje', 'cat_personal'],
    ['cine|pel[ií]culas?|concierto|boletos|entradas|juegos?|entretenimiento', 'cat_entertainment'],
    ['vuelo|hotel|viaje|vacaciones', 'cat_travel'],
    ['regalos?|cumplea[ñn]os', 'cat_gifts'],
    ['ropa|zapatos|tenis', 'cat_shopping'],
    ['colegiatura|libros|curso|escuela', 'cat_education'],
    ['guarder[ií]a|ni[ñn]era|pa[ñn]ales', 'cat_kids'],
  ] as const).map(([words, ...ids]) => [new RegExp(`(?<![\\p{L}])(?:${words})(?![\\p{L}])`, 'iu'), ...ids] as const),
];

/** Well-known merchants, for recognising them in lowercase text and writing them properly. */
export const KNOWN_MERCHANTS: readonly string[] = [
  'Walmart', 'Target', 'Costco', 'Amazon', 'Whole Foods', "Trader Joe's", 'Kroger', 'Safeway', 'Publix', 'Aldi', 'Starbucks', "Dunkin'",
  'Shell', 'Chevron', 'Exxon', 'Mobil', 'BP', 'Valero', 'Uber', 'Lyft', 'Netflix', 'Spotify', 'Hulu', 'Apple', 'Google',
  "McDonald's", 'Chipotle', 'Subway', 'Taco Bell', 'Chick-fil-A', 'DoorDash', 'Uber Eats', 'Instacart', 'CVS', 'Walgreens',
  'Home Depot', "Lowe's", 'Best Buy', 'IKEA', 'Etsy', 'eBay', 'Venmo', 'PayPal', 'Comcast', 'Verizon', 'AT&T', 'T-Mobile', 'Sephora', 'Ulta',
];

/** Words that end a merchant name ("at Walmart on groceries" → "Walmart"). */
export const MERCHANT_STOP = /^(?:on|for|in|with|using|via|by|today|tonight|yesterday|this|last|and|then|but|plus|also|from|to|at|around|about|when|which|that|because|so|my|the|a|an|i|we|it|of)$/i;
