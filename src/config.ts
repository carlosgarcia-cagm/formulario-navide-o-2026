export interface Option {
  id: string;
  label: string;
  detail?: string;
}

export const EVENT = {
  name: 'Cena Navideña entre Amigos',
  city: 'Guayaquil',
  closesAt: '2026-12-10T18:00:00-05:00',
  timezone: 'America/Guayaquil',
};

// Cada proteína pertenece a un menú del catálogo; price es el precio por persona en centavos.
export interface Protein extends Option {
  menu: string;
  price: number;
}

export const PROTEINS: Protein[] = [
  { id: 'lomo-res', label: 'Lomo de res', detail: 'Reducción de vino tinto', menu: 'Menú 1 Navidad Tradicional', price: 1350 },
  { id: 'pollo-cordon-bleu', label: 'Pollo cordon bleu', detail: 'Mozzarella, jamón y salsa de champiñones', menu: 'Menú 2 Delicia Gourmet', price: 1250 },
  { id: 'pechuga-pavo', label: 'Pechuga de pavo', detail: 'Salsa tradicional o de ciruelas', menu: 'Menú 3 Sabor Navideño', price: 1350 },
  { id: 'rollo-cerdo', label: 'Rollo de cerdo', detail: 'Queso crema, nueces, tocino y arándanos', menu: 'Menú 4 Especial de la Casa', price: 1350 },
];

export const DESSERTS: Option[] = [
  { id: 'tiramisu', label: 'Tiramisú' },
  { id: 'cheesecake-limon', label: 'Cheesecake de limón' },
  { id: 'cheesecake-maracuya', label: 'Cheesecake de maracuyá' },
];

export const RICES: Option[] = [
  { id: 'champinones', label: 'Arroz cremoso de champiñones' },
  { id: 'pesto', label: 'Arroz al pesto' },
  { id: 'navideno', label: 'Arroz navideño estilo árabe', detail: 'Fideos fritos, tocino y nueces' },
  { id: 'choclo', label: 'Arroz cremoso de choclo y queso' },
];

export const SALADS: Option[] = [
  { id: 'lechuga-gouda', label: 'Ensalada de lechuga y gouda', detail: 'Tomates cherry, pera al vino y arándanos' },
  { id: 'espinaca', label: 'Ensalada de espinaca', detail: 'Papitas fritas, pasas y aderezo de mayonesa, yogurt y miel' },
  { id: 'rusa', label: 'Ensalada rusa tradicional', detail: 'Frutas opcionales' },
  { id: 'fideos-tornillo', label: 'Ensalada de fideos tornillo', detail: 'Frutas, jamón y cilantro' },
];

export const CHANNELS = [
  { id: 'email', label: 'Correo electrónico' },
  { id: 'whatsapp', label: 'WhatsApp' },
];
