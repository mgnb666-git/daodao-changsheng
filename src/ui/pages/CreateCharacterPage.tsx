import { useMemo, useState } from 'react';
import {
  APPEARANCES,
  ITEM_BY_ID,
  METHOD_BY_ID,
  ORIGINS,
  ORIGIN_BY_ID,
  PHYSIQUES,
  ROOT_QUALITIES,
  ROOT_TYPE_BY_ID,
  TRAITS,
  birthplacesForOrigin,
  allowedQualitiesForRoot,
} from '../../content';
import {
  ageBonusFor,
  computePreview,
  freePointsFor,
  formatElementName,
  generateFateCards,
  generateRandomName,
  getAttributeModifiers,
  rollFreeElements,
  validateCreation,
} from '../../engine';
import type {
  AppearanceId,
  Attributes,
  BirthplaceId,
  CreationInput,
  CreationPreview,
  ElementKey,
  FateCard,
  Gender,
  OriginId,
  PhysiqueId,
  RootQualityId,
  RootTypeId,
  SpecialElementKey,
  TraitId,
} from '../../engine/types';
import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS, QUALITY_LABELS, ROOT_QUALITY_LABELS } from '../../engine/types';
import { useSession } from '../../app/session';
import { ConfirmDialog, Icon, PageHead, Seal, Collapsible, Chip } from '../components/common';
import { signed } from '../helpers';

const STEPS = ['身份', '身世', '命格', '定命'];
const STEP_HINTS = ['先定名姓与性情', '选择来处', '命格由天，亦可由己', '分配禀赋，落笔入世'];

function defaultAllocations(age: number): Attributes {
  const alloc: Attributes = { genGu: 2, wuXing: 2, shenShi: 2, qiYun: 1, meiLi: 0, tiPo: 2, xinJing: 1 };
  let extra = freePointsFor(age) - 10;
  if (extra > 0) {
    alloc.genGu += 1;
    extra -= 1;
  }
  if (extra > 0) {
    alloc.tiPo += 1;
    extra -= 1;
  }
  return alloc;
}

function formatElements(elements: ElementKey[], special?: SpecialElementKey): string {
  if (special) return formatElementName(special);
  if (!elements.length) return '无';
  return elements.map((element) => formatElementName(element)).join('、');
}

function methodNameFor(originId: OriginId, birthPlaceId: BirthplaceId): string {
  const origin = ORIGIN_BY_ID[originId];
  const methodId = origin.methodByBirthplace?.[birthPlaceId] ?? origin.methodId;
  return METHOD_BY_ID[methodId]?.name ?? '按出身而定';
}

export function CreateCharacterPage() {
  const seed = useSession((s) => s.creationSeed);
  const busy = useSession((s) => s.busy);
  const finishCreation = useSession((s) => s.finishCreation);
  const cancelCreation = useSession((s) => s.cancelCreation);

  const [step, setStep] = useState(1);
  const [name, setName] = useState(() => generateRandomName('male', seed, 0));
  const [nameNonce, setNameNonce] = useState(0);
  const [gender, setGender] = useState<Gender>('male');
  const [age, setAge] = useState(18);
  const [appearanceId, setAppearanceId] = useState<AppearanceId>('qing_jun');
  const [traitIds, setTraitIds] = useState<TraitId[]>([]);
  const [traitNotice, setTraitNotice] = useState<string | null>(null);
  const [originId, setOriginId] = useState<OriginId>('mortal_family');
  const [birthPlaceId, setBirthPlaceId] = useState<BirthplaceId>('xiaxia_qingshi');
  const [mode, setMode] = useState<'standard' | 'free'>('standard');
  const [fateNonce, setFateNonce] = useState(0);
  const [selectedCard, setSelectedCard] = useState(0);
  const [freeRoot, setFreeRoot] = useState<{
    typeId: RootTypeId;
    qualityId: RootQualityId | null;
    elements: ElementKey[];
    specialElement?: SpecialElementKey;
  }>(() => {
    const rolled = rollFreeElements('three', seed, 0);
    return { typeId: 'three', qualityId: 'liang', elements: rolled.elements, specialElement: rolled.specialElement };
  });
  const [freeElementNonce, setFreeElementNonce] = useState(0);
  const [freePhysique, setFreePhysique] = useState<PhysiqueId>('fan_ti');
  const [allocations, setAllocations] = useState<Attributes>(() => defaultAllocations(18));
  const [showCancel, setShowCancel] = useState(false);

  const fateCards = useMemo(() => generateFateCards(originId, seed, fateNonce), [originId, seed, fateNonce]);
  const safeCardIndex = Math.min(selectedCard, Math.max(0, fateCards.length - 1));
  const selectedFate: FateCard | undefined = fateCards[safeCardIndex];
  const chosenBirthplaces = birthplacesForOrigin(originId);

  const rootTypeId = mode === 'standard' && selectedFate ? selectedFate.rootTypeId : freeRoot.typeId;
  const rootQualityId = mode === 'standard' && selectedFate ? selectedFate.rootQualityId : freeRoot.qualityId;
  const elements = mode === 'standard' && selectedFate ? selectedFate.elements : freeRoot.elements;
  const specialElement = mode === 'standard' && selectedFate ? selectedFate.specialElement : freeRoot.specialElement;
  const physiqueId = mode === 'standard' && selectedFate ? selectedFate.physiqueId : freePhysique;

  const input: CreationInput = {
    name,
    gender,
    age,
    appearanceId,
    traitIds,
    originId,
    birthPlaceId,
    mode,
    fateCard: mode === 'standard' ? selectedFate : undefined,
    rootTypeId,
    rootQualityId,
    elements,
    specialElement,
    physiqueId,
    allocations,
  };

  const validation = validateCreation(input);
  let preview: CreationPreview | null = null;
  if (validation.ok) {
    try {
      preview = computePreview(input);
    } catch {
      preview = null;
    }
  }

  const mods = getAttributeModifiers({ originId, physiqueId, traitIds, appearanceId });
  const allocatedTotal = ATTRIBUTE_KEYS.reduce((sum, key) => sum + allocations[key], 0);
  const ageBonus = ageBonusFor(age);
  const freeTotal = freePointsFor(age);
  const remaining = freeTotal - allocatedTotal;

  const changeOrigin = (next: OriginId) => {
    setOriginId(next);
    setSelectedCard(0);
    const places = birthplacesForOrigin(next);
    setBirthPlaceId(places[0].id);
  };

  const switchMode = (next: 'standard' | 'free') => {
    if (next === mode) return;
    if (next === 'free' && selectedFate) {
      setFreeRoot({
        typeId: selectedFate.rootTypeId,
        qualityId: selectedFate.rootQualityId,
        elements: [...selectedFate.elements],
        specialElement: selectedFate.specialElement,
      });
      setFreePhysique(selectedFate.physiqueId);
    }
    setSelectedCard(0);
    setMode(next);
  };

  const chooseFreeRoot = (typeId: RootTypeId) => {
    const allowed = allowedQualitiesForRoot(typeId);
    const qualityId =
      typeId === 'none'
        ? null
        : allowed.some((q) => q.id === freeRoot.qualityId)
          ? freeRoot.qualityId
          : allowed[0]?.id ?? null;
    const nonce = freeElementNonce + 1;
    setFreeElementNonce(nonce);
    const rolled = rollFreeElements(typeId, seed, nonce);
    setFreeRoot({ typeId, qualityId, elements: rolled.elements, specialElement: rolled.specialElement });
  };

  const rerollFreeElements = () => {
    if (freeRoot.typeId === 'none') return;
    const nonce = freeElementNonce + 1;
    setFreeElementNonce(nonce);
    const rolled = rollFreeElements(freeRoot.typeId, seed, nonce);
    setFreeRoot((prev) => ({ ...prev, elements: rolled.elements, specialElement: rolled.specialElement }));
  };

  const toggleTrait = (id: TraitId) => {
    if (traitIds.includes(id)) {
      setTraitIds(traitIds.filter((item) => item !== id));
      setTraitNotice(null);
    } else if (traitIds.length >= 2) {
      setTraitNotice('性格至多选两种，可先取消一个再选。');
    } else {
      setTraitIds([...traitIds, id]);
      setTraitNotice(null);
    }
  };

  const changeAge = (next: number) => {
    const clamped = Math.max(18, Math.min(45, Math.round(Number.isFinite(next) ? next : 18)));
    setAge(clamped);
    setAllocations(defaultAllocations(clamped));
  };

  const changeAllocation = (key: keyof Attributes, delta: number) => {
    setAllocations((prev) => ({ ...prev, [key]: prev[key] + delta }));
  };

  const randomName = () => {
    const next = nameNonce + 1;
    setNameNonce(next);
    setName(generateRandomName(gender, seed, next));
  };

  const stepValid =
    step === 1
      ? !validation.errors.name && !validation.errors.age && !validation.errors.traits
      : step === 2
        ? !validation.errors.origin && !validation.errors.birthplace
        : step === 3
          ? !validation.errors.fate
          : validation.ok;

  const goNext = () => {
    if (!stepValid) return;
    setStep((value) => Math.min(4, value + 1));
    window.scrollTo({ top: 0 });
  };

  const goBack = () => {
    setStep((value) => Math.max(1, value - 1));
    window.scrollTo({ top: 0 });
  };

  const submit = async () => {
    if (!validation.ok || busy) return;
    await finishCreation(input);
  };

  return (
    <div className="creation-screen">
      <header className="creation-top">
        <div className="creation-top-inner">
          <div className="creation-brand">
            <Seal>道</Seal>
            <div>
              <p className="kicker">大道长生 · 入世</p>
              <p className="creation-brand-title">落笔命簿</p>
            </div>
          </div>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setShowCancel(true)} data-testid="cancel-creation">
            <Icon name="close" size={16} />
            返回标题
          </button>
        </div>
        <ol className="step-nav" aria-label="创建步骤">
          {STEPS.map((label, index) => {
            const stepNumber = index + 1;
            const state = stepNumber === step ? 'current' : stepNumber < step ? 'done' : 'todo';
            return (
              <li key={label} className={`step-item step-item--${state}`} aria-current={state === 'current' ? 'step' : undefined}>
                <span className="step-index">{state === 'done' ? <Icon name="check" size={13} /> : stepNumber}</span>
                <span className="step-label">{label}</span>
              </li>
            );
          })}
        </ol>
      </header>

      <main className="creation-main">
        <PageHead eyebrow={`第 ${step} 步 · ${STEP_HINTS[step - 1]}`} title={step === 1 ? '定名与性情' : step === 2 ? '选择你的来处' : step === 3 ? '命格三签' : '禀赋与入世'} lead={step === 4 ? '最后一步：分配自由属性。确认后，此命便写入命簿。' : undefined} />

        {step === 1 && (
          <div className="creation-step">
            <section className="card form-card" aria-labelledby="identity-heading">
              <h2 id="identity-heading" className="section-title">
                <span className="section-mark" aria-hidden="true" />
                名姓与形貌
              </h2>
              <div className="field">
                <label className="field-label" htmlFor="creation-name">
                  姓名
                </label>
                <div className="name-row">
                  <input
                    id="creation-name"
                    className="text-input"
                    type="text"
                    value={name}
                    maxLength={12}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={Boolean(validation.errors.name)}
                    aria-describedby="creation-name-hint"
                    onChange={(event) => setName(event.target.value)}
                    data-testid="name-input"
                  />
                  <button type="button" className="btn btn-secondary" onClick={randomName}>
                    <Icon name="reset" size={16} />
                    随机取名
                  </button>
                </div>
                <p id="creation-name-hint" className="field-hint">
                  1–12 个字符。姓名只是一枚落款，不必是宗谱上的名字。
                </p>
                {validation.errors.name && <p className="field-error">{validation.errors.name}</p>}
              </div>

              <div className="field-grid">
                <fieldset className="field">
                  <legend className="field-label">性别</legend>
                  <div className="chip-row" role="group" aria-label="性别选择">
                    {(
                      [
                        ['male', '男'],
                        ['female', '女'],
                        ['agender', '无相'],
                      ] as [Gender, string][]
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={`pick-chip ${gender === id ? 'is-active' : ''}`}
                        aria-pressed={gender === id}
                        onClick={() => setGender(id)}
                        data-testid={`gender-${id}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="field-hint">性别不影响数值与机缘，只影响称谓与风仪观感。</p>
                </fieldset>

                <div className="field">
                  <label className="field-label" htmlFor="creation-age">
                    入世年龄
                  </label>
                  <div className="age-row">
                    <button
                      type="button"
                      className="icon-btn step-btn"
                      aria-label="减少年龄"
                      onClick={() => changeAge(age - 1)}
                      disabled={age <= 18}
                    >
                      <Icon name="minus" size={17} />
                    </button>
                    <input
                      id="creation-age"
                      className="text-input age-input"
                      type="number"
                      min={18}
                      max={45}
                      value={age}
                      onChange={(event) => changeAge(Number(event.target.value))}
                      data-testid="age-input"
                    />
                    <button
                      type="button"
                      className="icon-btn step-btn"
                      aria-label="增加年龄"
                      onClick={() => changeAge(age + 1)}
                      disabled={age >= 45}
                    >
                      <Icon name="plus" size={17} />
                    </button>
                  </div>
                  <p className="field-hint">
                    18–45 岁。年岁越长，初始自由属性与碎灵石越多，但留给你的寿元也更短。
                    {ageBonus > 0 && ` 当前年龄加成：+${ageBonus} 属性、+${ageBonus * 100} 灵石。`}
                  </p>
                  {validation.errors.age && <p className="field-error">{validation.errors.age}</p>}
                </div>
              </div>
            </section>

            <section className="card form-card" aria-labelledby="appearance-heading">
              <h2 id="appearance-heading" className="section-title">
                <span className="section-mark" aria-hidden="true" />
                风仪
              </h2>
              <p className="section-lead">眉目气质，影响魅力；其他风仪标签将在后续社交中展开。</p>
              <div className="choice-grid choice-grid--appearance" role="group" aria-label="风仪选择">
                {APPEARANCES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`pick-card ${appearanceId === item.id ? 'is-active' : ''}`}
                    aria-pressed={appearanceId === item.id}
                    onClick={() => setAppearanceId(item.id)}
                  >
                    <span className="pick-card-title">{item.name}</span>
                    <span className="pick-card-sub">{item.charmBonus ? `魅力 +${item.charmBonus}` : '魅力 +0'}</span>
                    <span className="pick-card-desc">{item.description}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="card form-card" aria-labelledby="trait-heading">
              <h2 id="trait-heading" className="section-title">
                <span className="section-mark" aria-hidden="true" />
                性格 <span className="section-count">已选 {traitIds.length} / 2</span>
              </h2>
              <p className="section-lead">择两种本性。它们会影响你的修炼、破境、心魔、因果与事件检定。</p>
              <div className="choice-grid choice-grid--traits" role="group" aria-label="性格选择">
                {TRAITS.map((trait) => {
                  const active = traitIds.includes(trait.id);
                  const blocked = !active && traitIds.length >= 2;
                  return (
                    <button
                      key={trait.id}
                      type="button"
                      className={`pick-card pick-card--trait ${active ? 'is-active' : ''}`}
                      aria-pressed={active}
                      disabled={blocked}
                      onClick={() => toggleTrait(trait.id)}
                      data-testid={`trait-${trait.id}`}
                    >
                      <span className="pick-card-title">{trait.name}</span>
                      <span className="pick-card-desc">{trait.summary}</span>
                    </button>
                  );
                })}
              </div>
              {traitNotice && (
                <p className="field-error" role="status">
                  {traitNotice}
                </p>
              )}
              {traitIds.length > 0 && (
                <div className="trait-picked">
                  {traitIds.map((id) => {
                    const trait = TRAITS.find((item) => item.id === id)!;
                    return (
                      <div key={id} className="trait-picked-item">
                        <strong>{trait.name}</strong>
                        <span>{trait.description}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              {traitIds.length < 2 && <p className="field-hint">还需选择 {2 - traitIds.length} 种性格。</p>}
            </section>
          </div>
        )}

        {step === 2 && (
          <div className="creation-step">
            <section className="card form-card" aria-labelledby="origin-heading">
              <h2 id="origin-heading" className="section-title">
                <span className="section-mark" aria-hidden="true" />
                出身
              </h2>
              <p className="section-lead">出身决定初始属性、碎灵石、物品、起始法门与出生地，也影响命签的灵根权重。</p>
              <div className="choice-grid choice-grid--origins" role="group" aria-label="出身选择">
                {ORIGINS.map((origin) => (
                  <button
                    key={origin.id}
                    type="button"
                    className={`pick-card pick-card--origin ${originId === origin.id ? 'is-active' : ''}`}
                    aria-pressed={originId === origin.id}
                    onClick={() => changeOrigin(origin.id)}
                    data-testid={`origin-${origin.id}`}
                  >
                    <span className="pick-card-title">{origin.name}</span>
                    <span className="pick-card-sub">{origin.subtitle}</span>
                    <span className="pick-card-desc">
                      {origin.stones} 碎灵石 · {origin.startRealm === 'qi_refining' ? '炼气一层' : '凡人起步'}
                      {origin.pathPillCount > 0 ? ` · ${origin.pathPillCount} 枚修炼丹` : ''}
                      {origin.foundationPills > 0 ? ' · 筑基丹×1' : ''}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <div className="creation-two-col">
              <section className="card form-card" aria-labelledby="birthplace-heading">
                <h2 id="birthplace-heading" className="section-title">
                  <span className="section-mark" aria-hidden="true" />
                  出生地
                </h2>
                <p className="section-lead">不同地域灵气浓度不同，会影响引气修炼速度。P1 无地图移动，地点为你的初始居所。</p>
                <div className="birthplace-list" role="group" aria-label="出生地选择">
                  {chosenBirthplaces.map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      className={`birthplace-btn ${birthPlaceId === place.id ? 'is-active' : ''}`}
                      aria-pressed={birthPlaceId === place.id}
                      onClick={() => setBirthPlaceId(place.id)}
                      data-testid={`birthplace-${place.id}`}
                    >
                      <span className="birthplace-main">
                        <span className="birthplace-name">{place.name}</span>
                        <span className="birthplace-qi">
                          灵气 {place.qiLevel} 阶 · 修炼 ×{place.qiMult.toFixed(2)}
                        </span>
                      </span>
                      <span className="birthplace-desc">{place.description}</span>
                    </button>
                  ))}
                </div>
                {validation.errors.birthplace && <p className="field-error">{validation.errors.birthplace}</p>}
              </section>

              <section className="card card--highlight origin-aside" aria-label="出身一览">
                <p className="kicker">身世已定</p>
                <h2 className="aside-title">{ORIGIN_BY_ID[originId].name}</h2>
                <p className="aside-sub">{ORIGIN_BY_ID[originId].subtitle}</p>
                <div className="aside-rule" aria-hidden="true" />
                <ul className="fact-list">
                  <li>
                    <span>初始碎灵石</span>
                    <strong>{ORIGIN_BY_ID[originId].stones}</strong>
                  </li>
                  <li>
                    <span>起始境界</span>
                    <strong>{ORIGIN_BY_ID[originId].startRealm === 'qi_refining' ? '炼气一层（需有灵根）' : '凡人 · 凡胎'}</strong>
                  </li>
                  <li>
                    <span>起始法门</span>
                    <strong>{rootTypeId === 'none' ? '淬体诀（体修）' : methodNameFor(originId, birthPlaceId)}</strong>
                  </li>
                </ul>
                <Collapsible summary="展开背景故事">
                  <p className="long-text">{ORIGIN_BY_ID[originId].background}</p>
                </Collapsible>
                {rootTypeId === 'none' && (
                  <p className="aside-note">
                    <Icon name="leaf" size={15} /> 无灵根：将以「淬体诀」以体入道；宗门弟子会成为外门杂役，从凡人起步。
                  </p>
                )}
              </section>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="creation-step">
            <section className="card form-card" aria-labelledby="fate-heading">
              <div className="section-heading-row">
                <div>
                  <h2 id="fate-heading" className="section-title">
                    <span className="section-mark" aria-hidden="true" />
                    命格
                  </h2>
                  <p className="section-lead">标准命签由天定；自由命格则把选择握在自己手里。</p>
                </div>
                <div className="segmented" role="group" aria-label="命格模式">
                  <button
                    type="button"
                    className={`seg-btn ${mode === 'standard' ? 'is-active' : ''}`}
                    aria-pressed={mode === 'standard'}
                    onClick={() => switchMode('standard')}
                    data-testid="mode-standard"
                  >
                    标准命签
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${mode === 'free' ? 'is-active' : ''}`}
                    aria-pressed={mode === 'free'}
                    onClick={() => switchMode('free')}
                    data-testid="mode-free"
                  >
                    自由命格
                  </button>
                </div>
              </div>

              {mode === 'standard' ? (
                <>
                  <div className="fate-head-row">
                    <p className="field-hint">三签择一。灵根品质与体质决定你修行的起点；整组可重求，不消耗资源。</p>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setFateNonce((value) => value + 1);
                        setSelectedCard(0);
                      }}
                      data-testid="reroll-fate"
                    >
                      <Icon name="reset" size={15} />
                      重求命签
                    </button>
                  </div>
                  <div className="fate-grid" role="group" aria-label="命签选择">
                    {fateCards.map((card, index) => {
                      const root = ROOT_TYPE_BY_ID[card.rootTypeId];
                      const quality = card.rootQualityId ? ROOT_QUALITY_LABELS[card.rootQualityId] : '无品阶';
                      const physique = PHYSIQUES.find((item) => item.id === card.physiqueId)!;
                      const active = safeCardIndex === index;
                      return (
                        <button
                          key={card.id}
                          type="button"
                          className={`fate-card ${active ? 'is-active' : ''}`}
                          aria-pressed={active}
                          onClick={() => setSelectedCard(index)}
                          data-testid={`fate-card-${index}`}
                        >
                          <span className="fate-card-head">
                            <span className="fate-card-name">{['甲签', '乙签', '丙签'][index]}</span>
                            <span className="fate-card-check">{active && <Icon name="check" size={15} />}</span>
                          </span>
                          <span className="fate-card-root">
                            {root.name}
                            <span className="fate-card-quality">{quality}</span>
                          </span>
                          <span className="fate-card-line">五行：{formatElements(card.elements, card.specialElement)}</span>
                          <span className="fate-card-line">体质：{physique.name}</span>
                          <span className="fate-card-desc">{physique.description.split('；')[0]}</span>
                          {card.rootTypeId === 'none' && <span className="fate-card-note">以体入道 · 初始法门为淬体诀</span>}
                          {card.rootTypeId !== 'none' && (
                            <span className="fate-card-note">灵根效率 ×{(root.efficiency * (card.rootQualityId ? ({ fan: 0.85, liang: 1, shang: 1.2, ji: 1.45, tian: 1.8 } as const)[card.rootQualityId] : 1)).toFixed(2)}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {validation.errors.fate && <p className="field-error">{validation.errors.fate}</p>}
                </>
              ) : (
                <div className="free-fate">
                  <div className="field-block">
                    <h3 className="subheading">灵根类型</h3>
                    <div className="chip-grid" role="group" aria-label="自由命格：灵根类型">
                      {Object.values(ROOT_TYPE_BY_ID).map((root) => (
                        <button
                          key={root.id}
                          type="button"
                          className={`pick-chip pick-chip--wide ${freeRoot.typeId === root.id ? 'is-active' : ''}`}
                          aria-pressed={freeRoot.typeId === root.id}
                          onClick={() => chooseFreeRoot(root.id)}
                          data-testid={`free-root-${root.id}`}
                        >
                          {root.name}
                        </button>
                      ))}
                    </div>
                    <p className="field-hint">{ROOT_TYPE_BY_ID[freeRoot.typeId].tradeoff}</p>
                  </div>

                  {freeRoot.typeId !== 'none' && (
                    <div className="field-block">
                      <h3 className="subheading">灵根品质</h3>
                      <div className="chip-row" role="group" aria-label="自由命格：灵根品质">
                        {ROOT_QUALITIES.map((quality) => {
                          const allowed = allowedQualitiesForRoot(freeRoot.typeId).some((item) => item.id === quality.id);
                          return (
                            <button
                              key={quality.id}
                              type="button"
                              className={`pick-chip ${freeRoot.qualityId === quality.id ? 'is-active' : ''}`}
                              aria-pressed={freeRoot.qualityId === quality.id}
                              disabled={!allowed}
                              title={!allowed ? '不满足最低品质要求' : undefined}
                              onClick={() => setFreeRoot((prev) => ({ ...prev, qualityId: quality.id }))}
                              data-testid={`free-quality-${quality.id}`}
                            >
                              {quality.name} ×{quality.multiplier.toFixed(2)}
                            </button>
                          );
                        })}
                      </div>
                      <p className="field-hint">天灵根与变异灵根至少上品；混沌灵根至少极品。无灵根不设品阶。</p>
                    </div>
                  )}

                  <div className="field-block">
                    <div className="subheading-row">
                      <h3 className="subheading">五行 / 异种</h3>
                      {freeRoot.typeId !== 'none' && (
                        <button type="button" className="btn btn-quiet btn-sm" onClick={rerollFreeElements}>
                          <Icon name="reset" size={14} />
                          重掷五行
                        </button>
                      )}
                    </div>
                    <p className="free-elements">
                      {freeRoot.typeId === 'none' ? '无（以体入道）' : formatElements(freeRoot.elements, freeRoot.specialElement)}
                    </p>
                  </div>

                  <div className="field-block">
                    <h3 className="subheading">体质</h3>
                    <div className="chip-grid" role="group" aria-label="自由命格：体质">
                      {PHYSIQUES.map((physique) => (
                        <button
                          key={physique.id}
                          type="button"
                          className={`pick-chip pick-chip--wide ${freePhysique === physique.id ? 'is-active' : ''}`}
                          aria-pressed={freePhysique === physique.id}
                          onClick={() => setFreePhysique(physique.id)}
                          data-testid={`free-physique-${physique.id}`}
                        >
                          {physique.name}
                        </button>
                      ))}
                    </div>
                    <p className="field-hint">{PHYSIQUES.find((item) => item.id === freePhysique)?.description}</p>
                  </div>

                  {rootTypeId !== 'none' && (
                    <div className="free-route-note">
                      <Icon name="sparkle" size={16} />
                      <span>
                        当前出身对应的引气法门：{ORIGIN_BY_ID[originId].name} ·{' '}
                        {methodNameFor(originId, birthPlaceId)}
                        （以入世预览为准）。
                      </span>
                    </div>
                  )}
                  {validation.errors.fate && <p className="field-error">{validation.errors.fate}</p>}
                </div>
              )}
            </section>
          </div>
        )}

        {step === 4 && (
          <div className="creation-step">
            <div className="creation-confirm-grid">
              <div className="creation-confirm-main">
                <section className="card form-card" aria-labelledby="alloc-heading">
                  <div className="section-heading-row">
                    <div>
                      <h2 id="alloc-heading" className="section-title">
                        <span className="section-mark" aria-hidden="true" />
                        自由属性
                      </h2>
                      <p className="section-lead">
                        七项主属性各以 8 为根基，投入自由点后不得超过 15（随后叠加出身/体质/性格/风仪修正）。
                      </p>
                    </div>
                    <button type="button" className="btn btn-quiet btn-sm" onClick={() => setAllocations(defaultAllocations(age))}>
                      <Icon name="reset" size={14} />
                      恢复推荐
                    </button>
                  </div>
                  <div className="alloc-summary">
                    <span>
                      可分配 <strong>{freeTotal}</strong> 点
                    </span>
                    <span>
                      已分配 <strong>{allocatedTotal}</strong> 点
                    </span>
                    <span className={remaining === 0 ? 'alloc-ok' : 'alloc-left'}>
                      {remaining === 0 ? '已分配完毕' : `剩余 ${remaining} 点`}
                    </span>
                  </div>
                  <div className="alloc-list">
                    {ATTRIBUTE_KEYS.map((key) => {
                      const mod = mods[key] ?? 0;
                      const value = Math.min(20, 8 + allocations[key] + mod);
                      return (
                        <div className="alloc-row" key={key}>
                          <div className="alloc-label">
                            <span className="alloc-name">{ATTRIBUTE_LABELS[key]}</span>
                            <span className="alloc-mod">
                              8 + {allocations[key]}
                              {mod ? ` ${signed(mod)}` : ''} = <strong>{value}</strong>
                            </span>
                          </div>
                          <div className="alloc-controls">
                            <button
                              type="button"
                              className="icon-btn alloc-btn"
                              aria-label={`${ATTRIBUTE_LABELS[key]} 减一点`}
                              onClick={() => changeAllocation(key, -1)}
                              disabled={allocations[key] <= 0}
                              data-testid={`alloc-${key}-minus`}
                            >
                              <Icon name="minus" size={16} />
                            </button>
                            <span className="alloc-value" aria-label={`${ATTRIBUTE_LABELS[key]} 自由点`}>
                              {allocations[key]}
                            </span>
                            <button
                              type="button"
                              className="icon-btn alloc-btn"
                              aria-label={`${ATTRIBUTE_LABELS[key]} 加一点`}
                              onClick={() => changeAllocation(key, 1)}
                              disabled={allocations[key] >= 7 || remaining <= 0}
                              data-testid={`alloc-${key}-plus`}
                            >
                              <Icon name="plus" size={16} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {validation.errors.attributes && <p className="field-error">{validation.errors.attributes}</p>}
                  {ageBonus > 0 && (
                    <p className="field-hint">年龄加成已计入自由点：+{ageBonus} 点属性、+{ageBonus * 100} 碎灵石。</p>
                  )}
                </section>

                <section className="card form-card">
                  <h2 className="section-title">
                    <span className="section-mark" aria-hidden="true" />
                    已定命途
                  </h2>
                  {preview ? (
                    <div className="confirm-summary">
                      <div className="confirm-identity">
                        <Seal>{name.trim().slice(0, 1) || '命'}</Seal>
                        <div>
                          <p className="confirm-name">{name.trim()}</p>
                          <p className="confirm-sub">
                            {preview.originLabel} · {preview.affiliation} · {preview.birthPlace.name}
                          </p>
                        </div>
                      </div>
                      <dl className="preview-grid">
                        <div>
                          <dt>起始境界</dt>
                          <dd>{preview.startRealm === 'qi_refining' ? '炼气 · 一层' : '凡人 · 凡胎'}</dd>
                        </div>
                        <div>
                          <dt>起始法门</dt>
                          <dd>
                            {preview.method.name} · {QUALITY_LABELS[preview.method.qualityId]}
                          </dd>
                        </div>
                        <div>
                          <dt>灵根</dt>
                          <dd>
                            {ROOT_TYPE_BY_ID[rootTypeId].name}
                            {rootQualityId ? ` · ${ROOT_QUALITY_LABELS[rootQualityId]}` : ''} · {formatElements(elements, specialElement)}
                          </dd>
                        </div>
                        <div>
                          <dt>体质</dt>
                          <dd>{PHYSIQUES.find((p) => p.id === physiqueId)?.name}</dd>
                        </div>
                        <div>
                          <dt>性格</dt>
                          <dd>{traitIds.map((id) => TRAITS.find((t) => t.id === id)?.name).join('、')}</dd>
                        </div>
                        <div>
                          <dt>风仪</dt>
                          <dd>{APPEARANCES.find((a) => a.id === appearanceId)?.name}</dd>
                        </div>
                        <div>
                          <dt>碎灵石</dt>
                          <dd>{preview.stones}</dd>
                        </div>
                        <div>
                          <dt>初始心魔 / 因果</dt>
                          <dd>
                            {preview.heartDemon} / {preview.karma > 0 ? `+${preview.karma}` : preview.karma}
                          </dd>
                        </div>
                      </dl>
                      <div className="preview-items">
                        <span className="preview-label">行囊</span>
                        <div className="chip-row">
                          {preview.items.length ? (
                            preview.items.map((item) => (
                              <Chip key={item.defId} tone="gold">
                                {ITEM_BY_ID[item.defId]?.name ?? item.defId} ×{item.qty}
                              </Chip>
                            ))
                          ) : (
                            <Chip tone="muted">空</Chip>
                          )}
                        </div>
                      </div>
                      <Collapsible summary="展开命途背景">
                        <p className="long-text">{preview.background}</p>
                      </Collapsible>
                    </div>
                  ) : (
                    <p className="inline-warning">
                      <Icon name="warning" size={16} /> 请先完成自由属性分配，命途预览才会显现。
                    </p>
                  )}
                </section>
              </div>

              <aside className="card card--highlight creation-preview" aria-label="入世预览">
                <p className="kicker">落笔之前</p>
                <h2 className="aside-title">命途一览</h2>
                <p className="aside-sub">此命将写入本地命簿；确认后无法回到这一步修改，但可另启新一世。</p>
                <div className="aside-rule" aria-hidden="true" />
                {preview && (
                  <>
                    <div className="preview-attr-grid">
                      {ATTRIBUTE_KEYS.map((key) => (
                        <div key={key} className="preview-attr">
                          <span>{ATTRIBUTE_LABELS[key]}</span>
                          <strong>{preview.attributes[key]}</strong>
                        </div>
                      ))}
                    </div>
                    <ul className="fact-list">
                      <li>
                        <span>自由点合计</span>
                        <strong>{freeTotal}</strong>
                      </li>
                      <li>
                        <span>初始寿元</span>
                        <strong>{preview.startRealm === 'qi_refining' ? 120 : 80} 年</strong>
                      </li>
                      <li>
                        <span>地点灵气</span>
                        <strong>×{preview.birthPlace.qiMult.toFixed(2)}</strong>
                      </li>
                    </ul>
                    <p className="aside-note">
                      <Icon name="leaf" size={15} /> {preview.method.description}
                    </p>
                  </>
                )}
                {validation.ok ? (
                  <div className="inline-ok">
                    <Icon name="check" size={16} /> 命簿校验通过，可以入世。
                  </div>
                ) : (
                  <div className="inline-warning">
                    <Icon name="warning" size={16} />
                    <span>
                      {Object.values(validation.errors)
                        .filter(Boolean)
                        .map((item) => item)
                        .join(' ')}
                    </span>
                  </div>
                )}
              </aside>
            </div>
          </div>
        )}
      </main>

      <footer className="creation-footer">
        <div className="creation-footer-inner">
          <button type="button" className="btn btn-quiet" onClick={() => setShowCancel(true)} disabled={busy}>
            取消
          </button>
          <div className="creation-footer-right">
            {step > 1 && (
              <button type="button" className="btn btn-secondary" onClick={goBack} disabled={busy} data-testid="prev-step">
                <Icon name="arrowLeft" size={16} />
                上一步
              </button>
            )}
            {step < 4 ? (
              <button type="button" className="btn btn-primary" onClick={goNext} disabled={!stepValid || busy} data-testid="next-step">
                下一步
                <Icon name="arrowRight" size={16} />
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-lg" onClick={() => void submit()} disabled={!validation.ok || busy} data-testid="confirm-creation">
                <Icon name="sparkle" size={18} />
                {busy ? '落笔中…' : '就此入世'}
              </button>
            )}
          </div>
        </div>
      </footer>

      {showCancel && (
        <ConfirmDialog
          title="放弃此次入世？"
          confirmLabel="放弃并返回"
          cancelLabel="继续填写"
          danger
          onCancel={() => setShowCancel(false)}
          onConfirm={() => {
            setShowCancel(false);
            cancelCreation();
          }}
        >
          <p>尚未入世的命格不会写入命簿。已创建的角色与存档不受影响。</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
