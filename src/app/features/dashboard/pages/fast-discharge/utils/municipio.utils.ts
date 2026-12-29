import { EeMunicipio } from '../../../../../core/models/energy-expert.model';

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/** Municipio por nombre: exacto, después variante bilingüe ("Alacant/Alicante") y por último parcial. */
export function findMunicipio(list: EeMunicipio[], city: string): EeMunicipio | undefined {
  const name = normalize(city);
  if (!name) return undefined;
  return list.find(m => normalize(m.Nombre) === name)
      ?? list.find(m => normalize(m.Nombre).split('/').some(p => p.trim() === name))
      ?? list.find(m => normalize(m.Nombre).includes(name) || name.includes(normalize(m.Nombre).split('/')[0].trim()));
}
