/** País con su prefijo telefónico internacional. */
export interface PhoneCountry {
  /** Prefijo con "+", único en la lista (p. ej. "+34"). */
  code: string;
  name: string;
}

const DEFAULT_CODE = '+34';

/* Un país por prefijo (los que comparten el +1 van juntos) para que el prefijo identifique la opción. */
const COUNTRIES: PhoneCountry[] = [
  { code: '+355', name: 'Albania' },            { code: '+49',  name: 'Alemania' },
  { code: '+376', name: 'Andorra' },            { code: '+966', name: 'Arabia Saudí' },
  { code: '+213', name: 'Argelia' },            { code: '+54',  name: 'Argentina' },
  { code: '+374', name: 'Armenia' },            { code: '+61',  name: 'Australia' },
  { code: '+43',  name: 'Austria' },            { code: '+880', name: 'Bangladés' },
  { code: '+32',  name: 'Bélgica' },            { code: '+501', name: 'Belice' },
  { code: '+375', name: 'Bielorrusia' },        { code: '+591', name: 'Bolivia' },
  { code: '+387', name: 'Bosnia y Herzegovina' }, { code: '+55', name: 'Brasil' },
  { code: '+359', name: 'Bulgaria' },           { code: '+237', name: 'Camerún' },
  { code: '+974', name: 'Catar' },              { code: '+56',  name: 'Chile' },
  { code: '+86',  name: 'China' },              { code: '+357', name: 'Chipre' },
  { code: '+57',  name: 'Colombia' },           { code: '+82',  name: 'Corea del Sur' },
  { code: '+225', name: 'Costa de Marfil' },    { code: '+506', name: 'Costa Rica' },
  { code: '+385', name: 'Croacia' },            { code: '+53',  name: 'Cuba' },
  { code: '+45',  name: 'Dinamarca' },          { code: '+593', name: 'Ecuador' },
  { code: '+20',  name: 'Egipto' },             { code: '+503', name: 'El Salvador' },
  { code: '+971', name: 'Emiratos Árabes Unidos' }, { code: '+421', name: 'Eslovaquia' },
  { code: '+386', name: 'Eslovenia' },          { code: '+34',  name: 'España' },
  { code: '+1',   name: 'Estados Unidos, Canadá y Caribe' },
  { code: '+372', name: 'Estonia' },            { code: '+63',  name: 'Filipinas' },
  { code: '+358', name: 'Finlandia' },          { code: '+33',  name: 'Francia' },
  { code: '+220', name: 'Gambia' },             { code: '+995', name: 'Georgia' },
  { code: '+233', name: 'Ghana' },              { code: '+350', name: 'Gibraltar' },
  { code: '+30',  name: 'Grecia' },             { code: '+502', name: 'Guatemala' },
  { code: '+240', name: 'Guinea Ecuatorial' },  { code: '+509', name: 'Haití' },
  { code: '+504', name: 'Honduras' },           { code: '+36',  name: 'Hungría' },
  { code: '+91',  name: 'India' },              { code: '+62',  name: 'Indonesia' },
  { code: '+964', name: 'Irak' },               { code: '+98',  name: 'Irán' },
  { code: '+353', name: 'Irlanda' },            { code: '+354', name: 'Islandia' },
  { code: '+972', name: 'Israel' },             { code: '+39',  name: 'Italia' },
  { code: '+81',  name: 'Japón' },              { code: '+962', name: 'Jordania' },
  { code: '+371', name: 'Letonia' },            { code: '+961', name: 'Líbano' },
  { code: '+370', name: 'Lituania' },           { code: '+352', name: 'Luxemburgo' },
  { code: '+389', name: 'Macedonia del Norte' }, { code: '+60', name: 'Malasia' },
  { code: '+223', name: 'Mali' },               { code: '+356', name: 'Malta' },
  { code: '+212', name: 'Marruecos' },          { code: '+222', name: 'Mauritania' },
  { code: '+52',  name: 'México' },             { code: '+373', name: 'Moldavia' },
  { code: '+377', name: 'Mónaco' },             { code: '+382', name: 'Montenegro' },
  { code: '+977', name: 'Nepal' },              { code: '+505', name: 'Nicaragua' },
  { code: '+234', name: 'Nigeria' },            { code: '+47',  name: 'Noruega' },
  { code: '+64',  name: 'Nueva Zelanda' },      { code: '+31',  name: 'Países Bajos' },
  { code: '+92',  name: 'Pakistán' },           { code: '+507', name: 'Panamá' },
  { code: '+595', name: 'Paraguay' },           { code: '+51',  name: 'Perú' },
  { code: '+48',  name: 'Polonia' },            { code: '+351', name: 'Portugal' },
  { code: '+44',  name: 'Reino Unido' },        { code: '+420', name: 'República Checa' },
  { code: '+40',  name: 'Rumanía' },            { code: '+7',   name: 'Rusia' },
  { code: '+221', name: 'Senegal' },            { code: '+381', name: 'Serbia' },
  { code: '+65',  name: 'Singapur' },           { code: '+963', name: 'Siria' },
  { code: '+94',  name: 'Sri Lanka' },          { code: '+27',  name: 'Sudáfrica' },
  { code: '+46',  name: 'Suecia' },             { code: '+41',  name: 'Suiza' },
  { code: '+66',  name: 'Tailandia' },          { code: '+216', name: 'Túnez' },
  { code: '+90',  name: 'Turquía' },            { code: '+380', name: 'Ucrania' },
  { code: '+598', name: 'Uruguay' },            { code: '+58',  name: 'Venezuela' },
  { code: '+84',  name: 'Vietnam' },
];

/** España primero; el resto por orden alfabético. */
export const PHONE_COUNTRIES: readonly PhoneCountry[] = [
  ...COUNTRIES.filter(c => c.code === DEFAULT_CODE),
  ...COUNTRIES.filter(c => c.code !== DEFAULT_CODE).sort((a, b) => a.name.localeCompare(b.name, 'es')),
];

const BY_LONGEST_CODE = [...PHONE_COUNTRIES].sort((a, b) => b.code.length - a.code.length);

/**
 * Separa un teléfono guardado en prefijo y número local. Sin "+" se considera español
 * (así se guardan los móviles de España: 9 dígitos sin prefijo).
 */
export function splitPhone(phone: string | null | undefined): { code: string; local: string } {
  const p = (phone ?? '').replace(/[\s-]/g, '');
  if (!p.startsWith('+')) return { code: DEFAULT_CODE, local: p };
  const match = BY_LONGEST_CODE.find(c => p.startsWith(c.code));
  return match ? { code: match.code, local: p.slice(match.code.length) } : { code: DEFAULT_CODE, local: p.slice(1) };
}
