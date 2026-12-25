import type { BirthplaceDef, BirthplaceId, OriginDef } from '../engine/types';

export const BIRTHPLACES: BirthplaceDef[] = [
  {
    id: 'xiaxia_qingshi',
    name: '栖霞郡 · 青石村',
    regionName: '栖霞郡',
    qiLevel: 1,
    qiMult: 0.8,
    description: '青石铺路，炊烟绕山。凡人的日子慢得像溪水，偶有采药人说起山中灵气。',
  },
  {
    id: 'xiaxia_gudu',
    name: '栖霞郡 · 古渡口',
    regionName: '栖霞郡',
    qiLevel: 1,
    qiMult: 0.8,
    description: '旧渡无人，芦苇摇白。江水自远山来，带来些说不清的灵机与传闻。',
  },
  {
    id: 'daliang_inner',
    name: '大梁皇都 · 内城',
    regionName: '大梁皇都',
    qiLevel: 2,
    qiMult: 1.0,
    description: '宫墙千重，朱门似海。人间气运汇聚之地，偶尔也有修士来讨一杯茶。',
  },
  {
    id: 'daliang_outer',
    name: '大梁皇都 · 外城',
    regionName: '大梁皇都',
    qiLevel: 2,
    qiMult: 1.0,
    description: '市声如潮，车马喧嚣。凡人与低阶修士混居，坊间常有仙缘奇谈。',
  },
  {
    id: 'tianshu_shen',
    name: '天枢仙城 · 沈氏别院',
    regionName: '天枢仙城',
    qiLevel: 3,
    qiMult: 1.25,
    description: '飞檐映月，灯河不夜。仙城坊市中灵光浮沉，来往修士的衣袂都带着风。',
  },
  {
    id: 'tianshu_old',
    name: '天枢仙城 · 旧巷',
    regionName: '天枢仙城',
    qiLevel: 3,
    qiMult: 1.25,
    description: '旧巷狭窄，青苔爬满墙根，却仍能听到主街传来的法器叫卖与暮鼓声。',
  },
  {
    id: 'taicang_chu',
    name: '太苍山麓 · 楚氏别院',
    regionName: '太苍山脉',
    qiLevel: 3,
    qiMult: 1.25,
    description: '山雾在松间聚了又散，远处矿脉里偶有灵光一闪。太苍的风里带着铁与草药的味。',
  },
  {
    id: 'taiqing_outer',
    name: '太清山 · 外门院',
    regionName: '太清山',
    qiLevel: 4,
    qiMult: 1.5,
    description: '云海托起半座山门，钟声一响，石阶上的晨露仿佛都在颤动。',
  },
  {
    id: 'xumi_outer',
    name: '须弥山 · 外门院',
    regionName: '须弥山',
    qiLevel: 4,
    qiMult: 1.5,
    description: '古寺钟声穿林而来，莲池水面上浮着一层薄薄的灵光，让人的心也跟着静下。',
  },
  {
    id: 'xuehe_xixi',
    name: '血河渊 · 血溪村',
    regionName: '血河渊',
    qiLevel: 4,
    qiMult: 1.5,
    description: '溪水泛着暗红，山壁上有雷劈过的旧痕。村里人天黑后从不出门。',
  },
];

export const BIRTHPLACE_BY_ID = Object.fromEntries(
  BIRTHPLACES.map((place) => [place.id, place]),
) as Record<BirthplaceId, BirthplaceDef>;

export const ORIGINS: OriginDef[] = [
  {
    id: 'mortal_family',
    name: '凡人家庭',
    subtitle: '柴门闻犬吠，风雪夜归人',
    attributeMods: { tiPo: 1, xinJing: 1 },
    stones: 200,
    pathPillCount: 0,
    foundationPills: 0,
    extraItems: [{ defId: 'healing_pill', qty: 2 }],
    methodId: 'tuna_basic',
    birthplaces: ['xiaxia_qingshi', 'xiaxia_gudu'],
    startRealm: 'mortal',
    initialHeartDemon: 0,
    initialKarma: 0,
    affiliation: '栖霞郡乡民',
    background:
      '你生在栖霞郡一处普通农家，父母不曾指望你成仙，只盼你平平安安。可自小，你便爱在夜里看山脊上那一点游移的灵光。\n如今你十八岁，辞别了炊烟与田垄。行囊里只有两瓶伤药、几块碎灵石，和一句“累了就回来”。\n修行界没有人会为你铺路，但从今往后，每一步都是你自己选的。',
  },
  {
    id: 'cultivation_clan',
    name: '修仙世家',
    subtitle: '旧族门前，石狮子也识灵机',
    attributeMods: { genGu: 2, wuXing: 1 },
    stones: 1000,
    pathPillCount: 3,
    foundationPills: 1,
    extraItems: [],
    methodId: 'family_qi_method',
    birthplaces: ['tianshu_shen', 'taicang_chu'],
    startRealm: 'mortal',
    initialHeartDemon: 0,
    initialKarma: 0,
    affiliation: '修仙世家子弟',
    affiliationByBirthplace: {
      tianshu_shen: '天枢沈氏',
      taicang_chu: '太苍楚氏',
    },
    background:
      '你生在天枢沈氏/太苍楚氏这样的修仙世家，自幼见惯了灵药、符纸与长辈们不达眼底的笑。\n族中子弟十二岁便测灵根、习引气，你虽比不得最出众的那几位，却也分得三瓶聚气丹与一枚筑基丹。\n家族会给你庇护，也会向你要回报：试炼、联姻、继承，每一件都写着“为家族计”。修仙路，从来不是一个人的事。',
  },
  {
    id: 'fallen_clan',
    name: '落魄世家',
    subtitle: '旧匾半斜，风雨犹识姓氏',
    attributeMods: { genGu: 1, xinJing: 2 },
    stones: 100,
    pathPillCount: 1,
    foundationPills: 0,
    extraItems: [],
    methodId: 'fallen_clan_method',
    birthplaces: ['tianshu_old', 'xiaxia_qingshi'],
    startRealm: 'mortal',
    initialHeartDemon: 0,
    initialKarma: 0,
    affiliation: '落魄世家子弟',
    background:
      '你依稀记得祖宅门口那块半斜的匾额，也记得族谱里被墨笔重重划去的一页。\n家族败落之后，父母带着你搬进天枢旧巷/栖霞乡下。留下的，只有一卷残缺的玄品法诀和一句“莫让人看轻了”。\n旧日的仇家未必忘了你们。但穷人家的孩子，更早懂得把牙咽进肚里，也懂得机会要自己抢。',
  },
  {
    id: 'orphan',
    name: '孤儿',
    subtitle: '来处无名，去处由我',
    attributeMods: { qiYun: 1, tiPo: 1 },
    stones: 50,
    pathPillCount: 0,
    foundationPills: 0,
    extraItems: [{ defId: 'healing_pill', qty: 1 }],
    methodId: 'tuna_basic',
    birthplaces: ['xiaxia_qingshi', 'tianshu_old'],
    startRealm: 'mortal',
    initialHeartDemon: 0,
    initialKarma: 0,
    affiliation: '无门无派',
    background:
      '你不知自己的姓氏从哪里来，只记得养大你的老乞丐曾在雪夜里咳了半宿，然后把一枚看不出年头的玉牌塞进你手里。\n他走后，你靠替人跑腿、采药和一点小聪明活了下来。天枢旧巷里什么人都有，你学会了看人眼色，也学会了不轻易低头。\n如今你揣着五十碎灵石和一瓶伤药站在修行界的门外。没人欠你的，你也不欠谁。',
  },
  {
    id: 'royalty',
    name: '皇室贵族',
    subtitle: '金阶玉砌，亦是樊笼',
    attributeMods: { qiYun: 1, meiLi: 2 },
    stones: 2000,
    pathPillCount: 2,
    foundationPills: 0,
    extraItems: [{ defId: 'calming_pill', qty: 1 }],
    methodId: 'royal_breath_method',
    birthplaces: ['daliang_inner'],
    startRealm: 'mortal',
    initialHeartDemon: 0,
    initialKarma: 0,
    affiliation: '大梁皇族',
    background:
      '你在大梁皇都的深宫里长大。旁人羡你金玉满堂，却不知你自小看的便是朝堂上不动声色的刀光。\n皇室供奉里有几位低阶修士，你偷偷跟着学了些养元法门。如今宫墙已拦不住你，你带着一匣灵石和一枚龙纹玉佩走出内城。\n可皇姓是一张护身符，也是一张催命符。江湖上没人会忘记，你是谁家的孩子。',
  },
  {
    id: 'sect_disciple',
    name: '宗门弟子',
    subtitle: '山门一入，便是道途',
    attributeMods: { genGu: 1, wuXing: 1 },
    stones: 300,
    pathPillCount: 2,
    foundationPills: 1,
    extraItems: [],
    methodId: 'qingxu_qi_method',
    methodByBirthplace: {
      taiqing_outer: 'qingxu_qi_method',
      xumi_outer: 'dabei_method',
    },
    birthplaces: ['taiqing_outer', 'xumi_outer'],
    startRealm: 'qi_refining',
    initialHeartDemon: 0,
    initialKarma: 0,
    affiliation: '宗门弟子',
    affiliationByBirthplace: {
      taiqing_outer: '太清玄宗 · 外门',
      xumi_outer: '大悲禅寺 · 外门',
    },
    background:
      '你自幼被选入太清玄宗/大悲禅寺外门，扫地、担水、抄经、听讲，一晃便是许多年。\n师长说你根骨尚可，赐下一部入门法诀与两瓶聚气丹，又将一枚筑基丹收入你的行囊：“路要自己走，山门只能送你到这里。”\n你比散修多了几分安稳，也多了几分师门与人情。外门的屋檐能遮雨，却未必遮得住风。',
  },
  {
    id: 'demonic_orphan',
    name: '魔道遗孤',
    subtitle: '血河照影，生来带煞',
    attributeMods: { tiPo: 1, shenShi: 1 },
    stones: 1000,
    pathPillCount: 2,
    foundationPills: 0,
    extraItems: [],
    methodId: 'blood_river_method',
    birthplaces: ['xuehe_xixi'],
    startRealm: 'mortal',
    initialHeartDemon: 5,
    initialKarma: -10,
    affiliation: '血河魔宗外围',
    background:
      '你对血河渊的记忆，是暗红的溪水、夜里山壁上不灭的鬼火，还有大人们压低嗓音说起的“宗门”。\n父母据说是血河魔宗的外围散修，在你幼时死于一场追杀。留给你的是半篇《血河噬灵篇》和一句“活着比什么都要紧”。\n正道视你为余孽，魔道也未必把你当作自己人。你只能变强，强到没有人能再决定你的生死。',
  },
  {
    id: 'reincarnated',
    name: '大能转世',
    subtitle: '前世残梦，今朝重来',
    attributeMods: { wuXing: 2, shenShi: 3 },
    stones: 1000,
    pathPillCount: 2,
    foundationPills: 0,
    extraItems: [{ defId: 'calming_pill', qty: 1 }],
    methodId: 'ancient_memory_method',
    birthplaces: ['xiaxia_qingshi', 'tianshu_old'],
    startRealm: 'mortal',
    initialHeartDemon: 10,
    initialKarma: 0,
    heartDemonGainPct: 10,
    affiliation: '转世散修',
    background:
      '你本该记得很多事。可那些记忆像隔着深水看灯，只余几段残缺的功法、几个模糊的名字，和一种不该属于这个年纪的疲惫。\n转世之后，你成了栖霞乡下/天枢旧巷里一个普通孩子。直到某一天，识海里那部《古忆残篇》忽然亮了。\n你知道自己曾是某位了不得的人物，也知道前世未了的因果一定会找上门来。这一世，你是要重走来路，还是换一条道？',
  },
  {
    id: 'child_of_fate',
    name: '天命之子',
    subtitle: '生而有兆，气运如虹',
    attributeMods: { qiYun: 4, meiLi: 1 },
    stones: 300,
    pathPillCount: 2,
    foundationPills: 0,
    extraItems: [{ defId: 'calming_pill', qty: 1 }],
    methodId: 'fate_qi_method',
    birthplaces: ['xiaxia_qingshi', 'daliang_outer'],
    startRealm: 'mortal',
    initialHeartDemon: 0,
    initialKarma: 10,
    affiliation: '应运而生',
    background:
      '你出生那夜，有人看见栖霞山上空紫气横空，也有人看见大梁外城的枯井里开出一朵白莲。\n你自小便比旁人幸运些：跌下山崖会挂在树上，走丢时总有人把你送回来。可你渐渐觉察，那些“巧合”背后，似乎有许多目光在注视着你。\n命格说你气运极盛，是应运之人。可应运，也意味着要应劫。',
  },
];

export const ORIGIN_BY_ID = Object.fromEntries(
  ORIGINS.map((origin) => [origin.id, origin]),
) as Record<OriginDef['id'], OriginDef>;

export function birthplacesForOrigin(originId: OriginDef['id']): BirthplaceDef[] {
  return ORIGIN_BY_ID[originId].birthplaces.map((id) => BIRTHPLACE_BY_ID[id]);
}

export function originMethodFor(originId: OriginDef['id'], birthPlaceId: BirthplaceId): string {
  const origin = ORIGIN_BY_ID[originId];
  return origin.methodByBirthplace?.[birthPlaceId] ?? origin.methodId;
}

export function originAffiliationFor(originId: OriginDef['id'], birthPlaceId: BirthplaceId): string {
  const origin = ORIGIN_BY_ID[originId];
  return origin.affiliationByBirthplace?.[birthPlaceId] ?? origin.affiliation;
}
