import { ItemDef } from './types';

export const ITEMS: ItemDef[] = [
  // Защита (7)
  { id: 'talisman_active', name: 'Активный Талисман', shortDesc: 'Защищает здание от прорыва Сущностей ночью', category: 'protection', usable: true, consumable: false },
  { id: 'talisman_broken', name: 'Расколотый Талисман', shortDesc: 'Нужен Священник или Чертёж для починки', category: 'protection', usable: true, consumable: false },
  { id: 'barricade_planks', name: 'Доски для баррикад', shortDesc: 'Укрепляет окна и двери выбранного здания', category: 'protection', usable: true, consumable: true },
  { id: 'padlock_key', name: 'Ключ от замка', shortDesc: 'Запирает или отпирает дверь убежища', category: 'protection', usable: true, consumable: false },
  { id: 'bear_trap', name: 'Капкан', shortDesc: 'Останавливает Сущность или саботажника на 8с', category: 'protection', usable: true, consumable: true },
  { id: 'signal_flare', name: 'Сигнальная ракета', shortDesc: 'Отпугивает Сущностей от здания на 12с', category: 'protection', usable: true, consumable: true },
  { id: 'handcuffs', name: 'Наручники', shortDesc: 'Позволяют Шерифу поместить подозреваемого в Карцер', category: 'protection', usable: true, consumable: false },

  // Свет и связь (7)
  { id: 'flashlight', name: 'Фонарик', shortDesc: 'Освещает путь ночью и замедляет Сущностей', category: 'light_comms', usable: true, consumable: false },
  { id: 'oil_lantern', name: 'Керосиновая лампа', shortDesc: 'Тёплый круговой свет даже без электричества', category: 'light_comms', usable: true, consumable: false },
  { id: 'battery_pack', name: 'Батарейки', shortDesc: 'Восстанавливает заряд фонаря и +10% к Радио', category: 'light_comms', usable: true, consumable: true },
  { id: 'lighter', name: 'Зажигалка', shortDesc: 'Разжигает лампу и даёт короткую вспышку света', category: 'light_comms', usable: true, consumable: false },
  { id: 'walkie_talkie', name: 'Рация', shortDesc: 'Доступ к 3 радиоканалам по всему городку', category: 'light_comms', usable: true, consumable: false },
  { id: 'binoculars', name: 'Бинокль', shortDesc: 'Увеличивает дальность обзора карты', category: 'light_comms', usable: true, consumable: false },
  { id: 'broken_compass', name: 'Сломанный компас', shortDesc: 'Стрелка дрожит рядом с Заражённым или Деревом', category: 'light_comms', usable: true, consumable: false },

  // Ремонт и квесты (9)
  { id: 'fuel_can', name: 'Канистра с топливом', shortDesc: '+18% к ремонту Генератора', category: 'repair_quest', usable: true, consumable: true },
  { id: 'gear_part', name: 'Шестерня', shortDesc: '+15% к Генератору или Радиовышке', category: 'repair_quest', usable: true, consumable: true },
  { id: 'radio_tube', name: 'Радиолампа', shortDesc: '+20% к настройке Радиовышки SOS', category: 'repair_quest', usable: true, consumable: true },
  { id: 'blueprint_scroll', name: 'Чертёж', shortDesc: 'Чинит расколотый Талисман или +15% к ремонту', category: 'repair_quest', usable: true, consumable: true },
  { id: 'crowbar', name: 'Лом', shortDesc: 'Взламывает запертые двери и даёт +8% к ремонту', category: 'repair_quest', usable: true, consumable: false },
  { id: 'wire_cutters', name: 'Кусачки', shortDesc: 'Чинят или тайно перерезают провода', category: 'repair_quest', usable: true, consumable: false },
  { id: 'master_keyring', name: 'Связка ключей', shortDesc: 'Открывает любые двери и Карцер', category: 'repair_quest', usable: true, consumable: false },
  { id: 'rope_coil', name: 'Моток верёвки', shortDesc: 'Позволяет безопасно уходить через окна', category: 'repair_quest', usable: true, consumable: false },
  { id: 'torn_map', name: 'Фрагмент карты', shortDesc: '3 фрагмента открывают побег через Далёкое дерево', category: 'repair_quest', usable: true, consumable: false },

  // Выживание и расследование (9)
  { id: 'food_ration', name: 'Рацион еды', shortDesc: 'Пополняет запас еды и снимает Истощение', category: 'survival', usable: true, consumable: true },
  { id: 'thermos_coffee', name: 'Термос кофе', shortDesc: 'Мгновенно восстанавливает 100% стамины', category: 'survival', usable: true, consumable: true },
  { id: 'medkit', name: 'Аптечка', shortDesc: 'Полностью лечит себя или союзника рядом', category: 'survival', usable: true, consumable: true },
  { id: 'bandage_roll', name: 'Бинт', shortDesc: 'Восстанавливает здоровье и снимает кровотечение', category: 'survival', usable: true, consumable: true },
  { id: 'antidote_syringe', name: 'Шприц с антидотом', shortDesc: 'Снимает шёпот, паранойю и лечит', category: 'survival', usable: true, consumable: true },
  { id: 'clue_note', name: 'Записка-улика', shortDesc: 'Содержит наводку на саботажника или Заражённого', category: 'survival', usable: true, consumable: true },
  { id: 'magnifying_glass', name: 'Лупа', shortDesc: 'Улучшает проверку улик и обыск зданий', category: 'survival', usable: true, consumable: false },
  { id: 'bunk_bed', name: 'Койка убежища', shortDesc: 'Символ доступного спального места', category: 'survival', usable: false, consumable: false },
  { id: 'skull_danger', name: 'Метка угрозы', shortDesc: 'Индикатор прорыва Сущностей', category: 'survival', usable: false, consumable: false },
];

export const ITEM_MAP: Record<string, ItemDef> = Object.fromEntries(
  ITEMS.map((item) => [item.id, item])
);

export function getItem(id: string): ItemDef {
  return (
    ITEM_MAP[id] ?? {
      id,
      name: id,
      shortDesc: 'Неизвестный предмет',
      category: 'survival',
      usable: false,
      consumable: false,
    }
  );
}

export function getItemIconUrl(id: string): string {
  return `/assets/icons/${id}.png`;
}

export const LOOTABLE_ITEMS = ITEMS.filter(
  (i) => i.id !== 'bunk_bed' && i.id !== 'skull_danger' && i.id !== 'talisman_active' && i.id !== 'talisman_broken'
).map((i) => i.id);
