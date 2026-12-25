import type { EventDef } from '../engine/types';

/**
 * P1's eight authored personal events. Effects and numbers are frozen in
 * docs/01-P0-数值与契约冻结-v1.0.md. Event condition evaluation, cooldowns,
 * karma-weighted selection and checks live in src/engine/events.
 */
export const EVENTS: EventDef[] = [
  {
    id: 'wandering_merchant',
    title: '行商问路',
    subtitle: '山径 · 偶遇',
    body:
      '转过山坳，一辆半旧的骡车歪在路旁，车辙陷进了雨后的泥里。赶车的行商正蹲在轮边发愁，见你走来，连忙起身拱手：\n“这位道友，可识得前头的路？若是顺路，不妨同行一程。车上有些散碎丹药，也收些山货。”',
    weight: 12,
    cooldownDays: 45,
    karmaAffinity: 'good',
    choices: [
      {
        id: 'chat',
        label: '上前攀谈',
        description: '问问来路与山外近况。',
        check: { label: '魅力', metric: 'meiLi', base: 50, difficulty: 12, scale: 4 },
        success: {
          text: '你替行商看了路，又随口说了几句山中的见闻。他听得连连点头，临别时硬塞来一小袋碎灵石：“交个朋友，往后路过天枢，报我老周的名号。”',
          effects: [
            { type: 'stones', delta: 40 },
            { type: 'karma', delta: 2 },
          ],
        },
        failure: {
          text: '行商打量了你两眼，笑意淡了几分，只含糊应了两句便低头修车。你讨了个没趣，也不好再多问。',
          effects: [],
        },
      },
      {
        id: 'trade',
        label: '以三十碎灵石换一瓶回春丹',
        description: '他车上正有几瓶成色尚可的伤药。',
        requireStones: 30,
        success: {
          text: '行商掂了掂灵石，从车板下摸出一只青瓷小瓶递来。药香清苦，封口还带着新蜡。',
          effects: [
            { type: 'stones', delta: -30 },
            { type: 'giveItem', defId: 'healing_pill', qty: 1 },
          ],
        },
      },
      {
        id: 'leave',
        label: '拱手作别',
        description: '不多生事，继续赶路。',
        success: {
          text: '你指了方向，行商连声道谢。你未作停留，山风从身后吹过，骡铃渐渐远了。',
          effects: [],
        },
      },
    ],
  },
  {
    id: 'ancient_stele',
    title: '古碑残文',
    subtitle: '山壁 · 旧痕',
    body:
      '雨后的山壁塌了半面，露出半截埋在土里的青碑。碑上字迹被岁月磨得模糊，笔画间却仍有一线极淡的灵光缓缓游走。\n你蹲下身，指尖尚未触及石面，便觉识海深处有什么东西被轻轻拨动了一下。',
    weight: 10,
    cooldownDays: 120,
    karmaAffinity: 'neutral',
    choices: [
      {
        id: 'comprehend',
        label: '凝神参悟',
        description: '以悟性参详碑文中的残意。',
        check: { label: '悟性', metric: 'wuXing', base: 50, difficulty: 12, scale: 4.5 },
        success: {
          text: '碑文如水流过心间，你忽觉体内灵气自行运转起来。待回过神，天色已暗，胸中却多了一段说不清的道意。',
          effects: [{ type: 'cultivationPct', value: 10 }],
        },
        failure: {
          text: '那几个古字像活了过来，在识海中搅起一片刺痛。你闷哼一声，嘴角溢出一丝血，急忙退开。',
          effects: [
            { type: 'heartDemon', delta: 3, source: '古碑残意反噬' },
            { type: 'damage', raw: 5 },
          ],
        },
      },
      {
        id: 'copy',
        label: '谨慎拓印',
        description: '不强行参悟，只将可见的碑文记下。',
        check: { label: '神识', metric: 'shenShi', base: 50, difficulty: 11, scale: 4 },
        success: {
          text: '你以神识细细描摹每一道笔痕，将残文拓在心中。虽未得真意，却也为日后的修行添了一点底蕴。',
          effects: [{ type: 'cultivationPct', value: 4 }],
        },
        failure: {
          text: '碑上的灵光忽然一跳，你神识微震，眼前发黑，踉跄着坐倒在地。',
          effects: [
            { type: 'damage', raw: 4 },
            { type: 'heartDemon', delta: 1, source: '古碑残意反噬' },
          ],
        },
      },
      {
        id: 'leave',
        label: '不扰古物',
        description: '起身离开，任它继续埋在土里。',
        success: {
          text: '你拍了拍衣上的泥，朝古碑微微一揖，转身离去。有些机缘，未必非要握在手里。',
          effects: [],
        },
      },
    ],
  },
  {
    id: 'cold_pool_herb',
    title: '寒潭灵草',
    subtitle: '溪涧 · 灵机',
    body:
      '山涧深处有一汪碧寒的水潭，水面浮着薄薄的白雾。潭边石缝里，一株通体如冰的灵草正舒展着叶片，叶脉里有清光流转。\n寒气顺着脚踝往上爬。你心里明白，这草采得成，便是机缘；采不成，少不得要带一身伤回去。',
    weight: 11,
    cooldownDays: 90,
    karmaAffinity: 'good',
    choices: [
      {
        id: 'gather',
        label: '涉水采撷',
        description: '以灵力护体，抵御寒潭水气。',
        check: { label: '水抗', metric: 'res.water', base: 50, difficulty: 8, scale: 2.5 },
        success: {
          text: '你涉水而入，寒气被一层淡淡的水灵护住。灵草离土时轻轻一颤，被你稳稳收入玉盒。',
          effects: [
            { type: 'givePathPill', qty: 1 },
            { type: 'karma', delta: 1 },
          ],
        },
        failure: {
          text: '潭水寒气远超所料，冰冷刺骨。你咬牙抓住灵草，上岸时嘴唇已冻得发紫，手臂上留下一片青紫。',
          effects: [
            { type: 'damage', raw: 15 },
            { type: 'addCondition', condition: 'injury_light', daysMin: 2, daysMax: 4 },
          ],
        },
      },
      {
        id: 'body',
        label: '以体魄硬抗寒气',
        description: '不借灵力，凭肉身强取灵草。',
        check: { label: '体魄', metric: 'tiPo', base: 50, difficulty: 12, scale: 4 },
        success: {
          text: '你深吸一口气，直接探手入寒潭。刺骨的冷意让你眼前一白，却终究凭着一口气将灵草连根拔起。',
          effects: [{ type: 'givePathPill', qty: 1 }],
        },
        failure: {
          text: '你刚碰到灵草，冰寒便顺着经脉直冲而上。你闷哼着缩回手，还是被寒气伤了几分。',
          effects: [
            { type: 'damage', raw: 20 },
            { type: 'addCondition', condition: 'injury_light', daysMin: 2, daysMax: 4 },
          ],
        },
      },
      {
        id: 'leave',
        label: '不冒此险',
        description: '灵草再难得，也不值得拿命去换。',
        success: {
          text: '你在潭边站了片刻，将路线记在心里，转身离去。寒气渐渐从衣角散尽。',
          effects: [],
        },
      },
    ],
  },
  {
    id: 'fire_pit_embers',
    title: '地火余烬',
    subtitle: '山腹 · 地火',
    body:
      '山腹深处有一处旧时地火留下的裂隙，赤红的余烬在石缝间明灭，热浪扭曲了空气。\n寻常草木早已成灰，唯有裂隙边缘的岩石泛着暗金色的光。你体内的气血被热浪一逼，竟隐隐有几分沸腾。',
    weight: 9,
    cooldownDays: 120,
    karmaAffinity: 'neutral',
    conditions: [{ type: 'minRealm', realmIndex: 1 }],
    choices: [
      {
        id: 'quench',
        label: '引火淬体',
        description: '借地火余温淬炼肉身；火抗越高，越从容。',
        check: { label: '火抗', metric: 'res.fire', base: 45, difficulty: 8, scale: 2.5 },
        success: {
          text: '你盘坐于火脉支流之上，引入一缕温顺的地火游走四肢百骸。皮肉如被重锤锻打，痛楚过后，体魄竟实实在在地长了一分。',
          effects: [
            { type: 'permanentAttr', attr: 'tiPo', delta: 1, fallbackCultivationPct: 6 },
            { type: 'cultivationPct', value: 5 },
          ],
        },
        failure: {
          text: '地火毫无预兆地一窜，你护体灵光被烧穿一角。灼痛从胸口炸开，你狼狈地滚出裂隙。',
          effects: [
            { type: 'damage', raw: 25 },
            { type: 'addCondition', condition: 'injury_heavy', daysMin: 8, daysMax: 14 },
          ],
        },
      },
      {
        id: 'body',
        label: '以身引火',
        description: '强纳地火入体，成则体魄大进，败则伤势更重。',
        check: { label: '体魄', metric: 'tiPo', base: 45, difficulty: 13, scale: 4 },
        success: {
          text: '你赤手按上灼热的裂隙，任由热流灌入经脉。剧痛一波波涌来，你咬紧牙关硬撑过去，只觉筋骨如铁。',
          effects: [
            { type: 'permanentAttr', attr: 'tiPo', delta: 1, fallbackCultivationPct: 6 },
            { type: 'cultivationPct', value: 5 },
          ],
        },
        failure: {
          text: '地火比你预想的暴烈得多，热流反冲，烧伤了你的肺腑。你撑着石壁退开，喉间腥甜。',
          effects: [
            { type: 'damage', raw: 30 },
            { type: 'addCondition', condition: 'injury_heavy', daysMin: 10, daysMax: 16 },
          ],
        },
      },
      {
        id: 'leave',
        label: '敬而远之',
        description: '地火虽好，不是此刻能碰的。',
        success: {
          text: '你退到洞外，等身上的暑气散尽。回望洞口时，热浪仍在无声翻涌。',
          effects: [],
        },
      },
    ],
  },
  {
    id: 'heart_whisper',
    title: '心魔低语',
    subtitle: '识海 · 暗潮',
    body:
      '夜深打坐时，识海深处忽然浮起一个极轻的声音。它用你自己的口吻说话，说起你压在心底的恐惧、不甘与渴望：\n“循规蹈矩地修，要修到何年何月？若肯借我半分力，破境不过是弹指之间……”\n那声音不大，却像钩子一样，一下下扯着你的心神。',
    weight: 18,
    cooldownDays: 45,
    karmaAffinity: 'dark',
    conditions: [{ type: 'minHeartDemon', value: 20 }],
    choices: [
      {
        id: 'guard',
        label: '澄心守一',
        description: '以心境压住魔念，把它当作一场来的幻听。',
        check: { label: '心境', metric: 'xinJing', base: 50, difficulty: 12, scale: 4 },
        success: {
          text: '你不与它争辩，只将呼吸放缓，一念一念地数过心头。不知过了多久，那声音如退潮般散了。你只觉神识一清，修为竟也隐隐精进。',
          effects: [
            { type: 'heartDemon', delta: -5, source: '心魔低语' },
            { type: 'cultivationPct', value: 4 },
          ],
        },
        failure: {
          text: '你越是想压住它，那声音越是清晰。一句句质问像针扎进识海，等你猛地睁开眼时，后背已尽是冷汗。',
          effects: [{ type: 'heartDemon', delta: 3, source: '心魔低语' }],
        },
      },
      {
        id: 'borrow',
        label: '借魔念之力',
        description: '既然心魔也是力量，何不暂且取用？',
        success: {
          text: '你不再抗拒，任由那声音漫过识海。一股阴冷的力量顺着经脉涌开，修炼快得前所未有，心底却有什么东西被划开了一道口子。',
          effects: [
            { type: 'cultivationPct', value: 10 },
            { type: 'heartDemon', delta: 5, source: '借魔念取力' },
            { type: 'karma', delta: -2 },
          ],
        },
      },
      {
        id: 'ignore',
        label: '不去理会',
        description: '心魔由它起，也由它去。',
        success: {
          text: '你收功起身，把那些低语关在识海之外。它们没有消失，只是暂时安静下来。',
          effects: [],
        },
      },
    ],
  },
  {
    id: 'wild_beast',
    title: '山野妖兽',
    subtitle: '林间 · 兽影',
    body:
      '灌木深处传来一阵低沉的呼噜声，一双泛绿的眼睛在暗处亮起。那是一只独行的青毛山魁，前爪刨着地，显然把你当成了闯入领地的猎物。\n它的皮毛上有一道旧伤，气息不算巅峰，但獠牙仍泛着寒光。',
    weight: 11,
    cooldownDays: 75,
    karmaAffinity: 'neutral',
    choices: [
      {
        id: 'fight',
        label: '迎战',
        description: '以攻伐之势硬撼山魁；胜则除害得利，败则挂彩。',
        check: { label: '攻击', metric: 'attack', base: 55, difficulty: 35, scale: 0.8 },
        success: {
          text: '你瞅准山魁旧伤未愈的空当，抢步进身，一记重手打在它侧腹。山魁哀嚎一声，夹着尾巴钻进了林子。你在它巢边拾到几枚碎灵石，也算除了这一带的小害。',
          effects: [
            { type: 'cultivationPct', value: 6 },
            { type: 'stones', delta: 25 },
            { type: 'karma', delta: 2 },
          ],
        },
        failure: {
          text: '山魁比你想的更耐打。一爪拍开你的攻势，獠牙顺势划破了你的肩头。你忍着痛退了几步，它也没有追击，只低吼着退回林中。',
          effects: [
            { type: 'damage', raw: 18 },
            { type: 'addCondition', condition: 'injury_light', daysMin: 2, daysMax: 4 },
          ],
        },
      },
      {
        id: 'guard',
        label: '结势自守',
        description: '不求杀敌，只求全身而退。',
        check: { label: '防御', metric: 'defense', base: 55, difficulty: 35, scale: 0.8 },
        success: {
          text: '你沉肩立定，任山魁扑来又退去。几次试探无果，它终于失了兴致，转身没入密林。你衣上沾了些泥，人却无碍。',
          effects: [],
        },
        failure: {
          text: '山魁虚晃一爪，你格挡慢了半拍，被它撞得跌坐在地。等你爬起来，它已经衔着你的半截衣袖跑远了。',
          effects: [{ type: 'damage', raw: 10 }],
        },
      },
      {
        id: 'leave',
        label: '悄然退去',
        description: '不与野兽争这一时之气。',
        success: {
          text: '你缓缓后退，始终不与那双绿眼对视。退到林外，你才发觉掌心都是汗。',
          effects: [],
        },
      },
    ],
  },
  {
    id: 'herbal_healer',
    title: '溪畔药农',
    subtitle: '溪边 · 药香',
    body:
      '溪边茅屋前，一位头发花白的老药农正分拣刚采回来的草药。他抬头看了看你，皱纹里堆起一点笑：“这位小哥/姑娘面色不大好，是受伤了，还是修炼岔了气？”\n屋前竹匾上晒着各色药草，苦香混着水汽，闻着倒让人精神一振。',
    weight: 9,
    cooldownDays: 60,
    karmaAffinity: 'good',
    conditions: [
      {
        type: 'anyOf',
        conditions: [
          { type: 'hpBelowPct', value: 80 },
          { type: 'hasAnyInjury' },
        ],
      },
    ],
    choices: [
      {
        id: 'ask',
        label: '以礼求药',
        description: '向老药农讨一瓶伤药。',
        check: { label: '魅力', metric: 'meiLi', base: 50, difficulty: 12, scale: 4 },
        success: {
          text: '老药农听你说明来意，捻须一笑，从柜里摸出一个小瓷瓶：“拿去用吧。修道之人，谁还没个磕磕碰碰。”你郑重道了谢。',
          effects: [
            { type: 'giveItem', defId: 'healing_pill', qty: 1 },
            { type: 'karma', delta: 1 },
          ],
        },
        failure: {
          text: '老药农上下打量了你一番，摆摆手道：“药草也是辛苦采来的，老朽做的是小本营生。”你只得作罢。',
          effects: [],
        },
      },
      {
        id: 'learn',
        label: '请教识药',
        description: '跟着老药农辨认几味治伤的草药。',
        check: { label: '悟性', metric: 'wuXing', base: 50, difficulty: 11, scale: 4 },
        success: {
          text: '老药农随手掐了几片叶子，讲起药性、火候与配伍。你听得入神，依言嚼下一片苦涩的药草，伤处竟真的松快了不少。',
          effects: [
            { type: 'healPct', value: 20 },
            { type: 'removeCondition', condition: 'injury_light' },
          ],
        },
        failure: {
          text: '你听得半懂不懂，随手抓了一把闻着清香的草叶。老药农连忙拍掉你的手：“使不得，那是外敷的！”你舌根发麻，只得讪讪告辞。',
          effects: [{ type: 'damage', raw: 3 }],
        },
      },
      {
        id: 'leave',
        label: '道谢离去',
        description: '不叨扰老人家。',
        success: {
          text: '你朝老药农拱了拱手，继续赶路。身后传来晒药竹匾被风吹动的沙沙声。',
          effects: [],
        },
      },
    ],
  },
  {
    id: 'secluded_cache',
    title: '洞府遗珍',
    subtitle: '旧洞 · 禁制',
    body:
      '半塌的山壁后露出一扇被藤蔓遮住的石门。门楣上刻着早已失效的禁制纹路，纹路缝隙间却有一缕若有若无的灵光在游走，显然里面封着前人的旧物。\n石门上有一行小字：“有缘者入，贪心者死。”字迹潦草，像是匆忙间留下的。',
    weight: 8,
    cooldownDays: 99999,
    once: true,
    karmaAffinity: 'good',
    conditions: [{ type: 'minRealm', realmIndex: 1 }],
    choices: [
      {
        id: 'enter',
        label: '探入洞府',
        description: '以神识探查门内禁制，再决定如何取物。',
        check: { label: '神识', metric: 'shenShi', base: 45, difficulty: 12, scale: 4.5 },
        success: {
          text: '你以神识小心探入，绕开了几处一触即发的禁制，从石台上取下一只玉盒。盒中卧着一枚筑基丹，旁边还压着一页不知何人留下的修炼手记。你收好玉盒，朝空荡的洞府拱了拱手。',
          effects: [
            { type: 'giveItem', defId: 'foundation_pill', qty: 1 },
            { type: 'cultivationPct', value: 8 },
          ],
        },
        failure: {
          text: '你的神识刚触到内层禁制，石门后便亮起一片刺目的灵光。你急退数步，仍被余波扫中，识海一阵刺痛。',
          effects: [
            { type: 'damage', raw: 20 },
            { type: 'heartDemon', delta: 3, source: '洞府禁制反噬' },
          ],
        },
      },
      {
        id: 'seal',
        label: '封存遗泽',
        description: '不取分毫，以土石将石门重新掩好，留待后来有缘人。',
        success: {
          text: '你在门前默立片刻，搬来几块山石将洞口挡好，又扯下藤蔓掩住痕迹。这些东西或许该留给另一个恰逢其时的人。',
          effects: [{ type: 'karma', delta: 3 }],
        },
      },
      {
        id: 'leave',
        label: '悄然离开',
        description: '机缘虽好，也别把命搭进去。',
        success: {
          text: '你最后看了一眼那行小字，转身走进山道。有些门，不进也罢。',
          effects: [],
        },
      },
    ],
  },
];

export const EVENT_BY_ID = Object.fromEntries(EVENTS.map((event) => [event.id, event])) as Record<
  string,
  EventDef
>;

export const EVENT_IDS: string[] = EVENTS.map((event) => event.id);
