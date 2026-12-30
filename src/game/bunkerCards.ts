import { BunkerDossier, ProfessionDef } from './types';
import { getItem } from './items';

const SKILLS: string[] = [
  'Знает частоты старой рации',
  'Тихий шаг по дереву',
  'Ночное зрение',
  'Быстрая первая помощь',
  'Ловкие руки при ремонте',
  'Читает следы в грязи',
  'Выдерживает голод вдвое дольше',
  'Узнаёт фальшивую улыбку',
  'Знает план подвалов городка',
  'Крепко держит баррикады',
  'Чувствует запах гари и топлива',
  'Способен успокоить панику',
  'Разбирается в старых замках',
  'Помнит карту зацикленной дороги',
  'Слышит шаги за окном заранее',
  'Хороший слух на шёпот',
  'Умеет быстро бегать в темноте',
  'Различает ядовитые припасы',
  'Знает морзянку для вышки',
  'Не теряет голову при тревоге',
  'Опыт ночных дежурств',
  'Умеет вязать крепкие узлы',
];

const PHOBIAS: Array<{ id: string; text: string }> = [
  { id: 'claustrophobia', text: 'Клаустрофобия (штраф в Карцере)' },
  { id: 'nyctophobia', text: 'Никтофобия (узкий луч фонаря)' },
  { id: 'asthma', text: 'Астма (меньше стамины)' },
  { id: 'paranoia', text: 'Паранойя (ложные звуки шагов)' },
  { id: 'hemophobia', text: 'Гемофобия (паника при виде крови)' },
  { id: 'insomnia', text: 'Бессонница (усталость на рассвете)' },
  { id: 'acrophobia', text: 'Акрофобия (боится вышки)' },
  { id: 'monophobia', text: 'Монофобия (тяжело в одиночку)' },
  { id: 'pyrophobia', text: 'Пирофобия (боится ракетниц)' },
  { id: 'agoraphobia', text: 'Агорафобия (тревога на дороге)' },
  { id: 'tremor', text: 'Тремор рук (медленнее чинит)' },
  { id: 'migraine', text: 'Мигрень (чувствителен к сирене)' },
  { id: 'nearsighted', text: 'Близорукость (хуже видит в тумане)' },
  { id: 'somnambulism', text: 'Лунатизм (может выйти ночью)' },
  { id: 'bad_knee', text: 'Больное колено (тяжелее бежать)' },
  { id: 'cynicism', text: 'Недоверие (сложнее кооперироваться)' },
];

const SECRETS: string[] = [
  'Видел свет в окне Генераторной прошлой ночью',
  'Спрятал запас еды под полом Закусочной',
  'Знает, что один из Талисманов имеет трещину',
  'Слышал своё имя из леса перед закатом',
  'Раньше работал на той самой радиовышке',
  'Нашёл порванную куртку у Далёкого дерева',
  'Скрывает, что провалил эвакуацию группы',
  'Хранит чужой ключ в кармане пальто',
  'Уже однажды видел зацикленную дорогу',
  'Подозревает, что рация ловит не только людей',
  'Имеет старый шрам от ночного прорыва',
  'Прочитал дневник предыдущего Шерифа',
  'Тайно меняет батарейки по ночам',
  'Не доверяет никому из Дома Колонии',
  'Помнит голос, который звучал в голове',
  'Видел, как дверь Медпункта открылась сама',
  'Знает код запасного люка',
  'Был здесь за неделю до остальных',
  'Услышал, что Талисман можно сломать за 4 секунды',
  'Пришёл в городок вслед за пропавшим другом',
  'Спрятал фрагмент карты в книге',
  'Вчера разговаривал с тем, кого не было на перекличке',
];

const STARTER_LUGGAGE: string[] = [
  'flashlight',
  'bandage_roll',
  'thermos_coffee',
  'food_ration',
  'walkie_talkie',
  'barricade_planks',
  'lighter',
  'broken_compass',
  'magnifying_glass',
  'crowbar',
  'rope_coil',
  'fuel_can',
  'gear_part',
  'radio_tube',
  'wire_cutters',
  'master_keyring',
  'clue_note',
  'binoculars',
];

function pick<T>(arr: T[], idxSeed: number): T {
  const r = Math.abs(Math.floor(Math.random() * arr.length + idxSeed)) % arr.length;
  return arr[r];
}

export function generateBunkerDossier(profession: ProfessionDef, seed: number): BunkerDossier {
  const phobia = pick(PHOBIAS, seed * 3 + 1);
  const hobbyItemId = pick(STARTER_LUGGAGE, seed * 7 + 5);
  const item = getItem(hobbyItemId);
  const age = 21 + ((seed * 11 + Math.floor(Math.random() * 29)) % 42);

  return {
    profession: profession.name,
    professionId: profession.id,
    skill: pick(SKILLS, seed * 5 + 2),
    phobia: phobia.text,
    phobiaId: phobia.id,
    secret: pick(SECRETS, seed * 13 + 3),
    hobbyLuggage: item.name,
    hobbyItemId,
    age,
    healthText: 'Здоров',
    dayHistory: ['Прибыл в городок'],
    revealedFields: {
      profession: false,
      skill: false,
      phobia: false,
      secret: false,
      hobbyLuggage: false,
      ageHealth: false,
      dayHistory: false,
    },
  };
}
