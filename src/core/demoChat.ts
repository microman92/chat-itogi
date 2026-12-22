import type { RawMessage, RawTelegramExport } from '../types/telegram';

interface DemoSender {
  id: string;
  name: string;
}

function makeIsoAndUnix(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second = 0,
): { date: string; date_unixtime: string } {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const hh = String(hour).padStart(2, '0');
  const mi = String(minute).padStart(2, '0');
  const ss = String(second).padStart(2, '0');
  const unix = Math.floor(
    Date.UTC(year, month - 1, day, hour, minute, second) / 1000,
  );
  return {
    date: `${year}-${mm}-${dd}T${hh}:${mi}:${ss}`,
    date_unixtime: String(unix),
  };
}

/**
 * Генерирует локальный мульти-чат экспорт (друзья + коллеги) для демо-режима.
 */
export function buildDemoExport(): RawTelegramExport {
  const friends: DemoSender[] = [
    { id: 'user101', name: 'Артём' },
    { id: 'user102', name: 'Лера' },
    { id: 'user103', name: 'Дима' },
    { id: 'user104', name: 'Оля' },
  ];

  const messages1: RawMessage[] = [];
  let nextId = 1;

  const pushMsg = (
    sender: DemoSender,
    year: number,
    month: number,
    day: number,
    hour: number,
    minute: number,
    second: number,
    text: RawMessage['text'],
    extra: Partial<RawMessage> = {},
  ) => {
    const stamp = makeIsoAndUnix(year, month, day, hour, minute, second);
    messages1.push({
      id: nextId++,
      type: 'message',
      date: stamp.date,
      date_unixtime: stamp.date_unixtime,
      from: sender.name,
      from_id: sender.id,
      text,
      ...extra,
    });
  };

  messages1.push({
    id: nextId++,
    type: 'service',
    date: '2026-01-10T09:00:00',
    date_unixtime: '1768035600',
    text: '',
  });

  const samplePhrases = [
    'Короче, пицца сегодня в силе? 🍕🔥',
    'Настолки берём или опять три часа выбираем правила 😂',
    'Короче, я уже выехал, буду через десять минут 🚇',
    'Отличный маршрут для прогулки, давайте на выходных 👍🔥',
    'Пицца без ананасов — это принципиальный вопрос 😂🍕',
    'Короче, кофе и настолки спасут эту пятницу ☕🎲',
    'Погнали на квиз в четверг, команда почти собрана 🔥',
    'Смотрите какой маршрут на байдарках нашёл 🛶👍',
  ];

  const scheduleDays: Array<[number, number]> = [
    [1, 10],
    [1, 11],
    [1, 12],
    [1, 13],
    [1, 14],
    [1, 15],
    [1, 16],
    [2, 2],
    [2, 5],
    [2, 14],
    [2, 21],
    [3, 4],
    [3, 12],
    [3, 19],
    [3, 27],
    [4, 3],
    [4, 11],
    [4, 18],
    [4, 29],
    [5, 18],
    [5, 22],
    [6, 1],
    [6, 9],
    [6, 17],
    [7, 5],
    [7, 14],
    [8, 3],
    [8, 12],
  ];

  scheduleDays.forEach(([month, day], idx) => {
    const starter = idx % 3 === 0 ? friends[1]! : friends[0]!;
    const replyFast = friends[1]!;
    const nightOwl = friends[2]!;
    const linkHunter = friends[3]!;

    if (month === 5 && day === 18) {
      pushMsg(
        friends[3]!,
        2026,
        month,
        day,
        10,
        15,
        0,
        'Всем привет после майского затишья! Вернулась с дачи, запасной номер +7 999 123-45-67 и почта demo@example.com — пицца в пятницу? 🍕🔥',
      );
    } else {
      pushMsg(
        starter,
        2026,
        month,
        day,
        9 + (idx % 3),
        10,
        0,
        samplePhrases[idx % samplePhrases.length]!,
      );
    }

    pushMsg(
      replyFast,
      2026,
      month,
      day,
      9 + (idx % 3),
      10,
      25 + (idx % 20),
      'Короче, я за! Настолки и пицца звучат идеально 🔥😂',
    );

    pushMsg(
      friends[0]!,
      2026,
      month,
      day,
      9 + (idx % 3),
      14 + (idx % 4),
      10,
      'Забронировал стол на вечер, пицца и кофе готовы ☕🍕',
    );

    if (idx % 4 === 0) {
      pushMsg(
        friends[2]!,
        2026,
        month,
        day,
        14,
        30,
        0,
        '',
        { media_type: 'voice_message', duration_seconds: 42 + idx },
      );
    }
    if (idx % 5 === 0) {
      pushMsg(friends[1]!, 2026, month, day, 16, 5, 0, 'Зацените закат с пробежки 🔥', {
        photo: 'photos/photo_demo.jpg',
      });
    }

    pushMsg(
      friends[idx % 4]!,
      2026,
      month,
      day,
      21,
      5,
      0,
      'Короче, сегодня настолки прошли легендарно 🎲🔥',
    );
    pushMsg(
      replyFast,
      2026,
      month,
      day,
      21,
      5,
      35,
      'Подтверждаю, особенно финальный раунд 😂👍',
    );

    if (idx % 3 === 0) {
      const url = `https://example.org/events/weekend-${idx}?token=secret123`;
      pushMsg(
        linkHunter,
        2026,
        month,
        day,
        21,
        20,
        0,
        ['Нашла крутое место на субботу ', { type: 'link', text: url }, ' 👍'],
        {
          text_entities: [
            { type: 'plain', text: 'Нашла крутое место на субботу ' },
            { type: 'link', text: url },
            { type: 'plain', text: ' 👍' },
          ],
        },
      );
    }

    if (idx % 2 === 0) {
      pushMsg(
        nightOwl,
        2026,
        month,
        day,
        1 + (idx % 3),
        15,
        0,
        'Кто не спит, я тут нашёл новую настолку про космос 🎲🔥',
      );
    }
  });

  const burstTexts = [
    'Подождите',
    'Я только что понял',
    'Мы же забыли взять кубики',
    'И фишки из прошлого набора',
    'Хотя нет, нашёл в рюкзаке',
    'Отбой тревоги 😂',
    'Несу пиццу и всё остальное 🍕',
  ];
  burstTexts.forEach((txt, i) => {
    pushMsg(friends[0]!, 2026, 6, 17, 19, i, 12, txt);
  });

  pushMsg(
    friends[1]!,
    2026,
    7,
    14,
    20,
    40,
    0,
    'Короче, собрала полный план нашей субботней поездки за город, чтобы никто не потерялся: выезжаем в 09:30 от северного выхода, термосы и настолки берёт @artem_demo, билеты лежат по ссылке https://tickets.example.com/order?code=99887766, если что — пишите на trip@example.org. По еде решили взять пиццу, фрукты и чай, обратно планируем вернуться к девяти вечера без спешки и пробок!',
  );

  // Дополнительные события для расширенного пакета номинаций:
  // правки, поздние ответы (> 24 ч), файлы, GIF/стикеры/пересылки, видеофайлы, кружочки, короткие ответы и дневной рекорд
  const extraReplies: Array<[number, number, string]> = [
    [2, 5, 'Давай всё-таки пиццу к 19:00?'],
    [3, 12, 'Напомню про январский список настолок!'],
    [4, 18, 'Возвращаюсь к первому треду — бронь подтвердили!'],
  ];
  extraReplies.forEach(([m, d, txt], i) => {
    pushMsg(friends[3]!, 2026, m, d, 13, 20 + i, 0, txt, {
      reply_to_message_id: 2,
      file: `files/checklist-${i + 1}.pdf`,
      file_name: `checklist-${i + 1}.pdf`,
    });
  });

  for (let i = 0; i < 4; i += 1) {
    pushMsg(friends[2]!, 2026, 3, 12, 12, 10 + i, 0, 'Ок', {
      edited: '2026-03-12T12:15:00',
    });
    pushMsg(friends[1]!, 2026, 4, 11, 15, 10 + i, 0, '', {
      media_type: i < 3 ? 'video_message' : 'video_file',
      duration_seconds: 18 + i,
    });
  }

  for (let i = 0; i < 3; i += 1) {
    pushMsg(friends[0]!, 2026, 2, 14, 14, 5 + i, 0, '', {
      media_type: i % 2 === 0 ? 'animation' : 'sticker',
    });
    pushMsg(friends[0]!, 2026, 6, 17, 11, 30 + i, 0, 'Срочная заметка на вечер', {
      forwarded_from: 'Канал настолок',
    });
  }

  ['Да!', 'Го', 'Иду'].forEach((shortText, i) => {
    pushMsg(friends[2]!, 2026, 4, 3, 15, i, 0, shortText);
  });

  [
    'Спасибо большое за организацию, очень выручила!',
    'Пожалуйста, рад помочь, хорошего дня!',
    'Отлично, спасибо всем за отличную игру!',
  ].forEach((politeText, i) => {
    pushMsg(friends[3]!, 2026, 3, 19, 13, 40 + i, 0, politeText);
  });

  // Дополняем дневной рекорд на 2026-06-17 (>= 10 сообщений за день у Артёма)
  for (let i = 0; i < 4; i += 1) {
    pushMsg(friends[0]!, 2026, 6, 17, 16, i, 0, `Уточнение по игре #${i + 1}?`);
  }

  // Разный темп общения для двух рейтингов и портретов с небольшой выборкой.
  const guests = ['Маша', 'Ваня', 'Ника', 'Саша', 'Миша', 'Настя', 'Илья', 'Катя'];
  guests.forEach((name, index) => {
    const sender = { id: 'guest' + index, name };
    for (let i = 0; i <= index; i += 1) {
      const [month, day] = scheduleDays[i * 3]!;
      pushMsg(sender, 2026, month, day, 18, 10 + index, 0,
        ['Я приду!', 'Кто берёт карты?', 'Уже в пути 🚲', 'До вечера!'][(i + index) % 4]);
    }
  });
  scheduleDays.forEach(([month, day]) => {
    pushMsg({ id: 'bot1', name: 'GameNightBot' }, 2026, month, day, 17, 0, 0,
      'Напоминание: регистрация на вечер открыта 🤖');
  });

  const colleagues: DemoSender[] = [
    { id: 'user201', name: 'Максим' },
    { id: 'user202', name: 'Света' },
    { id: 'user203', name: 'Игорь' },
  ];

  const messages2: RawMessage[] = [];
  let workId = 1;
  for (let d = 1; d <= 12; d += 1) {
    const s1 = makeIsoAndUnix(2026, 4, d, 10, 0, 0);
    const s2 = makeIsoAndUnix(2026, 4, d, 10, 1, 10);
    const s3 = makeIsoAndUnix(2026, 4, d, 15, 20, 0);
    messages2.push(
      {
        id: workId++,
        type: 'message',
        date: s1.date,
        date_unixtime: s1.date_unixtime,
        from: colleagues[0]!.name,
        from_id: colleagues[0]!.id,
        text: 'Доброе утро, релиз сегодня без созвона, только чек-лист 👍',
      },
      {
        id: workId++,
        type: 'message',
        date: s2.date,
        date_unixtime: s2.date_unixtime,
        from: colleagues[1]!.name,
        from_id: colleagues[1]!.id,
        text: 'Окей, задачи в доске обновила, тесты зелёные 🔥',
      },
      {
        id: workId++,
        type: 'message',
        date: s3.date,
        date_unixtime: s3.date_unixtime,
        from: colleagues[2]!.name,
        from_id: colleagues[2]!.id,
        text: 'Сборка прошла, можно закрывать спринт и пить кофе ☕',
      },
    );
  }

  // Демо-чат «Любимые» (меньше сообщений, чем в чате 5001, чтобы 5001 оставался первым после сортировки)
  const couple: DemoSender[] = [
    { id: 'user301', name: 'Аня' },
    { id: 'user302', name: 'Саша' },
  ];
  const messages3: RawMessage[] = [];
  let coupleId = 1;
  const pushCouple = (
    sender: DemoSender,
    year: number,
    month: number,
    day: number,
    hour: number,
    minute: number,
    second: number,
    text: RawMessage['text'],
    extra: Partial<RawMessage> = {},
  ) => {
    const stamp = makeIsoAndUnix(year, month, day, hour, minute, second);
    messages3.push({
      id: coupleId++,
      type: 'message',
      date: stamp.date,
      date_unixtime: stamp.date_unixtime,
      from: sender.name,
      from_id: sender.id,
      text,
      ...extra,
    });
  };

  const coupleDays: Array<[number, number]> = [
    [1, 14], [1, 15], [1, 16], [1, 17], [1, 18], [1, 19],
    [2, 2], [2, 8], [2, 14], [2, 22],
    [3, 3], [3, 8], [3, 15], [3, 24],
    [4, 4], [4, 12], [4, 20], [4, 28],
    [5, 6], [5, 19], [5, 29],
    [6, 7], [6, 15], [6, 25],
    [7, 4], [7, 13], [7, 26],
    [8, 5], [8, 14], [8, 21],
  ];

  const morningAnna = [
    'Доброе утро, солнышко! Как спалось, котик? На выходных хочу в нашу любимую кофейню на прогулку ❤️',
    'Доброе утро, родной! Скучаю по нашим завтракам, вечерам с сериалом и длинным разговорам 🥰',
    'Доброе утро, малыш! Поставила наш общий плейлист, сразу стало тепло на душе 💕',
    'Доброе утро, зайка! Спасибо за вчерашний ужин и прогулку по набережной, было волшебно ✨',
    'Доброе утро, любимый! А ты поел? Не забудь взять тёплую кофту перед выходом на улицу 😘',
  ];
  const morningSasha = [
    'Доброе утро, милая! Уже скучаю, обнимаю крепко и жду вечернюю прогулку до кофейни ❤️',
    'И тебе доброе утро, булочка! Сегодня вечером закажем пиццу и посмотрим новое кино вместе 🥰',
    'Доброе утро, солнышко! Я тебя очень люблю, спасибо что всегда рядом и поддерживаешь меня 💕',
    'Доброе утро, зайка! Слушаю наш плейлист по дороге на работу, считаю часы до выходных 😘',
    'Доброе утро, котик! Встретимся после работы, купим вкусный ужин и устроим марафон сериала 🫂',
  ];
  const dayAnna = [
    'Я тебя очень люблю ❤️ Правда, иногда очень люблю пиццу с грибами, но тебя гораздо сильнее! 😂',
    'Зайка, заглянула в нашу кофейню, взяла два рафа и круассаны — прогулка на выходных точно в силе?',
    'Не люблю рано вставать в понедельник, зато люблю тебя бесконечно и очень жду обнимашки вечером 💋',
    'Котик, нашла уютное кино на вечер и обновила плейлист для поездки за город в выходные 🥰',
    'Малыш, у меня сегодня смешной день на работе, расскажу всё за ужином! Очень соскучилась 💕',
    'Родной, посмотри какое красивое фото парка, давай в субботу устроим долгую прогулку с кофе',
  ];
  const daySasha = [
    'И я тебя люблю, солнышко! Обожаю тебя и наши маленькие вечерние традиции с пиццей и сериалом ❤️',
    'Булочка, ты моя радость! Целую, обнимаю и скоро буду дома — приготовим вкусный ужин вместе 🥰',
    'Люблю тебя? Конечно! Безумно влюблён в тебя до сих пор, I love you, моя любимая 💕',
    'Котик, уже забронировал билеты в кино и сохранил новую кофейню на карте для наших выходных!',
    'Зайка, спасибо за заботу, ты всегда знаешь как поднять настроение — слушаю наш плейлист и улыбаюсь 😘',
    'Скучаю ужасно, солнышко! Давай после работы погуляем час по парку, а потом закажем пиццу 🫂',
  ];
  const nightLines = [
    'Спокойной ночи, котик! Сладких снов, целую крепко и очень люблю тебя ❤️',
    'Спокойной ночи, солнышко! Обнимаю мысленно до самого утра, спасибо за этот тёплый день 🥰',
    'Добрых снов, зайка! Мур, пусть приснится море, кофейня и наши идеальные выходные 💕',
    'Спокойной ночи, родной! Сладких снов, завтра снова будем вместе гулять и смотреть сериал 😘',
  ];

  coupleDays.forEach(([month, day], idx) => {
    const annaFirst = idx % 3 !== 2;
    if (annaFirst) {
      pushCouple(couple[0]!, 2026, month, day, 8 + (idx % 2), 20, 0, morningAnna[idx % morningAnna.length]!);
      pushCouple(couple[1]!, 2026, month, day, 8 + (idx % 2), 21, 30, morningSasha[idx % morningSasha.length]!);
    } else {
      pushCouple(couple[1]!, 2026, month, day, 8, 15, 0, morningSasha[idx % morningSasha.length]!);
      pushCouple(couple[0]!, 2026, month, day, 8, 17, 10, morningAnna[idx % morningAnna.length]!);
    }

    pushCouple(couple[0]!, 2026, month, day, 13, 10 + (idx % 10), 0, dayAnna[idx % dayAnna.length]!,
      idx % 5 === 0 ? { photo: 'photos/couple_demo.jpg' } : idx % 6 === 0 ? { edited: `2026-0${month}-${String(day).padStart(2, '0')}T13:25:00` } : {},
    );
    pushCouple(couple[1]!, 2026, month, day, 13, 12 + (idx % 10), 20, daySasha[idx % daySasha.length]!,
      idx % 7 === 0 ? { media_type: 'sticker' } : {},
    );

    if (idx % 2 === 0) {
      pushCouple(
        idx % 4 === 0 ? couple[0]! : couple[1]!,
        2026, month, day, 23, 15, 0,
        nightLines[idx % nightLines.length]!,
      );
    }
    if (idx % 4 === 0) {
      pushCouple(couple[1]!, 2026, month, day, 18, 40, 0, '', {
        media_type: 'voice_message',
        duration_seconds: 55 + idx * 2,
      });
    }
    if (idx % 6 === 0) {
      pushCouple(couple[0]!, 2026, month, day, 19, 5, 0, '', {
        media_type: 'video_message',
        duration_seconds: 22 + idx,
      });
    }
    if (idx % 5 === 1) {
      pushCouple(couple[0]!, 2026, month, day, 1, 20, 0, 'Не спится, вспоминаю нашу вечернюю прогулку и наш плейлист, очень скучаю по тебе, любимый ❤️');
    }
  });

  // Короткая серия и длинное письмо для номинаций «Поток нежности» и «Самое длинное письмо»
  ['Солнышко', 'Я только что вспомнила', 'Как классно мы тогда гуляли в парке', 'Давай повторим в эти выходные с пиццей и кино!'].forEach((t, i) => {
    pushCouple(couple[0]!, 2026, 6, 15, 20, i, 10, t);
  });
  pushCouple(
    couple[1]!,
    2026,
    7,
    13,
    21,
    30,
    0,
    'Солнышко, я написал маленькое письмо перед нашими выходными: спасибо за каждую прогулку до кофейни, за наш плейлист, за смех над сериалом и за то, что даже обычный понедельник рядом с тобой становится тёплым. Я тебя очень люблю и безумно ценю всё, что мы строим вдвоём ❤️',
  );
  // Вопрос-ответ для ily и возвращения после паузы в мае
  pushCouple(couple[0]!, 2026, 5, 19, 10, 0, 0, 'Вернулись с поездки и я снова по тебе скучаю! I love you, ily, обнимаю крепко, котик ❤️', {
    reply_to_message_id: 2,
  });

  // Отдельные сообщения для честного разбора (не являются прямыми признаниями)
  pushCouple(couple[0]!, 2026, 3, 15, 15, 10, 0, 'Очень люблю пиццу с грибами и горячий кофе по утрам 🍕');
  pushCouple(couple[1]!, 2026, 4, 20, 16, 45, 0, 'Обожаю гулять по набережной после дождя');
  pushCouple(couple[0]!, 2026, 2, 22, 11, 20, 0, 'Не люблю рано вставать в понедельник, особенно когда за окном дождь');
  pushCouple(couple[1]!, 2026, 6, 7, 17, 5, 0, 'Я не люблю опаздывать в кино');
  pushCouple(couple[0]!, 2026, 7, 4, 14, 15, 0, 'Люблю ли я тебя? Даже не спрашивай 😂');
  pushCouple(couple[1]!, 2026, 8, 5, 19, 40, 0, 'Люблю тебя?');

  return {
    chats: {
      list: [
        {
          id: 5001,
          name: 'Пятничный совет (демо)',
          type: 'private_group',
          messages: messages1,
        },
        {
          id: 5002,
          name: 'Коллеги без созвонов (демо)',
          type: 'private_supergroup',
          messages: messages2,
        },
        {
          id: 5003,
          name: 'Аня и Саша — любимые (демо)',
          type: 'personal_chat',
          messages: messages3,
        },
      ],
    },
  };
}
