import { useEffect, useMemo, useState } from 'react';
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
import { Chip, ConfirmDialog, Icon, PageHead, Pager, Seal } from '../components/common';
import { signed } from '../helpers';
import '../styles/creation-screens.css';

const STEPS = ['身份', '身世', '命格', '定命'];
const STEP_HINTS = ['先定名姓与性情', '选择来处', '命格由天，亦可由己', '分配禀赋，落笔入世'];

const QUALITY_MULTIPLIER: Record<RootQualityId, number> = {
  fan: 0.85,
  liang: 1,
  shang: 1.2,
  ji: 1.45,
  tian: 1.8,
};

const FATE_SIGNS = ['甲签', '乙签', '丙签'];

type IdentityTab = 'name' | 'appearance' | 'traits';
type OriginTab = 'origin' | 'birthplace';
type FinalTab = 'alloc' | 'preview';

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

function realmLabelForOrigin(originId: OriginId): string {
  return ORIGIN_BY_ID[originId].startRealm === 'qi_refining' ? '炼气一层（需有灵根）' : '凡人 · 凡胎';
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

  /* One-screen navigation state. Each step shows exactly one of these views. */
  const [identityTab, setIdentityTab] = useState<IdentityTab>('name');
  const [originTab, setOriginTab] = useState<OriginTab>('origin');
  const [originStoryOpen, setOriginStoryOpen] = useState(false);
  const [freePage, setFreePage] = useState(0);
  const [finalTab, setFinalTab] = useState<FinalTab>('alloc');
  const [destinyStoryOpen, setDestinyStoryOpen] = useState(false);
  const [nextAttempted, setNextAttempted] = useState(false);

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

  // Any edit (not a tab switch) clears the "next was attempted" nudge.
  useEffect(() => {
    setNextAttempted(false);
  }, [step, name, gender, age, appearanceId, traitIds, originId, birthPlaceId, mode, selectedCard, fateNonce, freeRoot, freePhysique, allocations]);

  const changeOrigin = (next: OriginId) => {
    setOriginId(next);
    setSelectedCard(0);
    const places = birthplacesForOrigin(next);
    setBirthPlaceId(places[0].id);
    setNextAttempted(false);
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
    setFreePage(0);
    setMode(next);
    setNextAttempted(false);
  };

  const selectIdentityTab = (next: IdentityTab) => {
    setIdentityTab(next);
    setNextAttempted(false);
  };

  const selectOriginTab = (next: OriginTab) => {
    setOriginTab(next);
    setOriginStoryOpen(false);
    setNextAttempted(false);
  };

  const selectFinalTab = (next: FinalTab) => {
    setFinalTab(next);
    setDestinyStoryOpen(false);
    setNextAttempted(false);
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
    setNextAttempted(false);
  };

  const rerollFreeElements = () => {
    if (freeRoot.typeId === 'none') return;
    const nonce = freeElementNonce + 1;
    setFreeElementNonce(nonce);
    const rolled = rollFreeElements(freeRoot.typeId, seed, nonce);
    setFreeRoot((prev) => ({ ...prev, elements: rolled.elements, specialElement: rolled.specialElement }));
    setNextAttempted(false);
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
    setNextAttempted(false);
  };

  const changeAge = (next: number) => {
    const clamped = Math.max(18, Math.min(45, Math.round(Number.isFinite(next) ? next : 18)));
    setAge(clamped);
    setAllocations(defaultAllocations(clamped));
    setNextAttempted(false);
  };

  const changeAllocation = (key: keyof Attributes, delta: number) => {
    setAllocations((prev) => ({ ...prev, [key]: prev[key] + delta }));
    setNextAttempted(false);
  };

  const randomName = () => {
    const next = nameNonce + 1;
    setNameNonce(next);
    setName(generateRandomName(gender, seed, next));
    setNextAttempted(false);
  };

  /**
   * Next never silently stalls: missing required input is either fixed on the
   * current view or the wizard switches to the tab/page that contains it and
   * raises a visible (and announced) notice.
   */
  const goNext = () => {
    if (busy) return;
    if (step === 1) {
      if (validation.errors.name || validation.errors.age) {
        setIdentityTab('name');
        setNextAttempted(true);
        return;
      }
      if (validation.errors.traits) {
        setIdentityTab('traits');
        setNextAttempted(true);
        return;
      }
    } else if (step === 2) {
      if (validation.errors.origin) {
        setOriginStoryOpen(false);
        setOriginTab('origin');
        setNextAttempted(true);
        return;
      }
      if (validation.errors.birthplace) {
        setOriginTab('birthplace');
        setNextAttempted(true);
        return;
      }
    } else if (step === 3) {
      if (validation.errors.fate) {
        if (mode === 'free') {
          setFreePage(/品质|体质|灵根选择/.test(validation.errors.fate) ? 1 : 0);
        }
        setNextAttempted(true);
        return;
      }
    }
    setNextAttempted(false);
    setOriginStoryOpen(false);
    setDestinyStoryOpen(false);
    setStep((value) => Math.min(4, value + 1));
    window.scrollTo({ top: 0 });
  };

  const goBack = () => {
    setNextAttempted(false);
    setOriginStoryOpen(false);
    setDestinyStoryOpen(false);
    setStep((value) => Math.max(1, value - 1));
    window.scrollTo({ top: 0 });
  };

  const submit = async () => {
    if (!validation.ok || busy) return;
    await finishCreation(input);
  };

  /* What is still missing, for the slim footer reminder and the next notice. */
  const footerHint =
    step === 1
      ? validation.errors.name
        ? '名姓待补全'
        : validation.errors.age
          ? '年龄需修正'
          : validation.errors.traits
            ? `性格还差 ${2 - traitIds.length} 种`
            : null
      : step === 2
        ? validation.errors.origin
          ? '待选出身'
          : validation.errors.birthplace
            ? '待选出生地'
            : null
        : step === 3 && validation.errors.fate
          ? '命格待调整'
          : null;

  const stepIssue =
    step === 1
      ? validation.errors.name
        ? '已切到「名姓」页：请先修正标红的字段。'
        : validation.errors.age
          ? '已切到「名姓」页：请先修正入世年龄。'
          : validation.errors.traits
            ? '已切到「性格」页：请选满两种性格后再继续。'
            : null
      : step === 2
        ? validation.errors.origin
          ? '已切到「出身」页：请先选择出身。'
          : validation.errors.birthplace
            ? '已切到「出生地」页：请选择适用于当前出身的出生地。'
            : null
        : step === 3 && validation.errors.fate
          ? mode === 'free' && freePage === 1
            ? '已切到「品质与体质」页：请检查标红提示后再继续。'
            : '命格尚未就绪，请检查当前页的标红提示后再继续。'
          : null;

  const notice = nextAttempted ? stepIssue : null;

  const selectedAppearance = APPEARANCES.find((item) => item.id === appearanceId) ?? APPEARANCES[0];
  const selectedOrigin = ORIGIN_BY_ID[originId];
  const originPlaces = chosenBirthplaces;
  const selectedPhysique = PHYSIQUES.find((item) => item.id === freePhysique) ?? PHYSIQUES[0];
  const noRoot = rootTypeId === 'none';
  const startRealmText = selectedOrigin.startRealm === 'qi_refining' ? '炼气一层' : '凡人起步';
  const currentOriginMethod = noRoot ? '淬体诀（体修）' : methodNameFor(originId, birthPlaceId);
  const confirmBlockedMessage = validation.ok
    ? null
    : Object.values(validation.errors)
        .filter(Boolean)
        .join(' ');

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
                <span className="step-index">{state === 'done' ? <Icon name="check" size={12} /> : stepNumber}</span>
                <span className="step-label">{label}</span>
              </li>
            );
          })}
        </ol>
      </header>

      <main className="creation-main">
        <PageHead
          eyebrow={`第 ${step} 步 · ${STEP_HINTS[step - 1]}`}
          title={step === 1 ? '定名与性情' : step === 2 ? '选择你的来处' : step === 3 ? '命格三签' : '禀赋与入世'}
        />

        {notice && (
          <p className="creation-notice" role="alert" data-testid="creation-notice">
            <Icon name="warning" size={14} />
            <span>{notice}</span>
          </p>
        )}

        {step === 1 && (
          <div className="screen-tabs creation-deck">
            <div className="screen-tabbar" role="tablist" aria-label="身份分区">
              {(
                [
                  ['name', '名姓'],
                  ['appearance', '风仪'],
                  ['traits', '性格'],
                ] as [IdentityTab, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`creation-tab-${id}`}
                  aria-selected={identityTab === id}
                  aria-controls={`creation-panel-${id}`}
                  className={`screen-tab ${identityTab === id ? 'is-active' : ''}`}
                  onClick={() => selectIdentityTab(id)}
                  data-testid={`screen-tab-${id}`}
                >
                  <span>{label}</span>
                  {id === 'traits' && <em className="screen-tab-badge">{traitIds.length}/2</em>}
                </button>
              ))}
            </div>

            <div
              className="screen-tab-panel creation-panel"
              role="tabpanel"
              id={`creation-panel-${identityTab}`}
              aria-labelledby={`creation-tab-${identityTab}`}
            >
              {identityTab === 'name' && (
                <div className="cs-view cs-name-view">
                  <section className="card form-card cs-card" aria-labelledby="identity-heading">
                    <h2 id="identity-heading" className="section-title">
                      <span className="section-mark" aria-hidden="true" />
                      名姓与形貌
                    </h2>

                    <div className="cs-field">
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
                        <button type="button" className="btn btn-secondary cs-name-random" onClick={randomName}>
                          <Icon name="reset" size={15} />
                          随机取名
                        </button>
                      </div>
                      <p id="creation-name-hint" className="field-hint">
                        1–12 个字符。姓名只是一枚落款，不必是宗谱上的名字。
                      </p>
                      {validation.errors.name && (
                        <p className="field-error" role="alert">
                          {validation.errors.name}
                        </p>
                      )}
                    </div>

                    <fieldset className="cs-field cs-fieldset">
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
                            onClick={() => {
                              setGender(id);
                              setNextAttempted(false);
                            }}
                            data-testid={`gender-${id}`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <p className="field-hint">性别不影响数值与机缘，只影响称谓与风仪观感。</p>
                    </fieldset>

                    <div className="cs-field">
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
                        <span className="cs-age-range">18–45 岁</span>
                      </div>
                      <p className="field-hint">
                        年岁越长，初始自由属性与碎灵石越多，寿元越短。
                        {ageBonus > 0 && ` 当前年龄加成：+${ageBonus} 属性、+${ageBonus * 100} 灵石。`}
                      </p>
                      {validation.errors.age && (
                        <p className="field-error" role="alert">
                          {validation.errors.age}
                        </p>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {identityTab === 'appearance' && (
                <div className="cs-view">
                  <section className="card form-card cs-card" aria-labelledby="appearance-heading">
                    <div className="cs-head">
                      <h2 id="appearance-heading" className="section-title">
                        <span className="section-mark" aria-hidden="true" />
                        风仪
                      </h2>
                      <span className="cs-head-note">已选 · {selectedAppearance.name}</span>
                    </div>
                    <p className="field-hint cs-lead">眉目气质，影响魅力；其他风仪标签将在后续社交中展开。</p>
                    <div className="cs-grid cs-grid--3 cs-grid--appearance" role="group" aria-label="风仪选择">
                      {APPEARANCES.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`cs-choice ${appearanceId === item.id ? 'is-active' : ''}`}
                          aria-pressed={appearanceId === item.id}
                          onClick={() => {
                            setAppearanceId(item.id);
                            setNextAttempted(false);
                          }}
                          title={item.description}
                          data-testid={`appearance-${item.id}`}
                        >
                          <span>{item.name}</span>
                          <span className="cs-choice-sub">魅力 +{item.charmBonus}</span>
                        </button>
                      ))}
                    </div>
                    <div className="cs-detail cs-detail--pin" aria-live="polite">
                      <p className="cs-detail-name">
                        <strong>{selectedAppearance.name}</strong>
                        <span>魅力 +{selectedAppearance.charmBonus}</span>
                      </p>
                      <p>{selectedAppearance.description}</p>
                    </div>
                  </section>
                </div>
              )}

              {identityTab === 'traits' && (
                <div className="cs-view">
                  <section className="card form-card cs-card" aria-labelledby="trait-heading">
                    <div className="cs-head">
                      <h2 id="trait-heading" className="section-title">
                        <span className="section-mark" aria-hidden="true" />
                        性格 <span className="section-count">已选 {traitIds.length} / 2</span>
                      </h2>
                      <span className="cs-head-note">点选查看详述</span>
                    </div>
                    <p className="field-hint cs-lead">择两种本性。它们会影响你的修炼、破境、心魔、因果与事件检定。</p>
                    <div className="cs-grid cs-grid--4 cs-grid--traits" role="group" aria-label="性格选择">
                      {TRAITS.map((trait) => {
                        const active = traitIds.includes(trait.id);
                        const blocked = !active && traitIds.length >= 2;
                        return (
                          <button
                            key={trait.id}
                            type="button"
                            className={`cs-choice cs-choice--trait ${active ? 'is-active' : ''}`}
                            aria-pressed={active}
                            disabled={blocked}
                            onClick={() => toggleTrait(trait.id)}
                            title={trait.summary}
                            data-testid={`trait-${trait.id}`}
                          >
                            <span>{trait.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="trait-picked cs-trait-detail" aria-live="polite">
                      {traitIds.length === 0 ? (
                        <p className="field-hint">点选任意两种性格，此处会显示它们对命途的影响。</p>
                      ) : (
                        traitIds.map((id) => {
                          const trait = TRAITS.find((item) => item.id === id)!;
                          return (
                            <div key={id} className="trait-picked-item cs-trait-item">
                              <strong>{trait.name}</strong>
                              <span>
                                {trait.summary} {trait.description}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                    {traitNotice && (
                      <p className="field-error" role="status">
                        {traitNotice}
                      </p>
                    )}
                    {traitIds.length < 2 && <p className="field-hint cs-trait-hint">还需选择 {2 - traitIds.length} 种性格。</p>}
                  </section>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="screen-tabs creation-deck">
            <div className="screen-tabbar" role="tablist" aria-label="身世分区">
              <button
                type="button"
                role="tab"
                id="creation-tab-origin"
                aria-selected={originTab === 'origin'}
                aria-controls="creation-panel-origin"
                className={`screen-tab ${originTab === 'origin' ? 'is-active' : ''}`}
                onClick={() => selectOriginTab('origin')}
                data-testid="screen-tab-origin"
              >
                <span>出身</span>
              </button>
              <button
                type="button"
                role="tab"
                id="creation-tab-birthplace"
                aria-selected={originTab === 'birthplace'}
                aria-controls="creation-panel-birthplace"
                className={`screen-tab ${originTab === 'birthplace' ? 'is-active' : ''}`}
                onClick={() => selectOriginTab('birthplace')}
                data-testid="screen-tab-birthplace"
              >
                <span>出生地</span>
              </button>
            </div>

            <div
              className="screen-tab-panel creation-panel"
              role="tabpanel"
              id={`creation-panel-${originTab}`}
              aria-labelledby={`creation-tab-${originTab}`}
            >
              {originTab === 'origin' && !originStoryOpen && (
                <div className="cs-view">
                  <section className="card form-card cs-card" aria-labelledby="origin-heading">
                    <div className="cs-head">
                      <h2 id="origin-heading" className="section-title">
                        <span className="section-mark" aria-hidden="true" />
                        出身
                      </h2>
                      <button
                        type="button"
                        className="btn btn-quiet btn-sm cs-head-btn"
                        onClick={() => setOriginStoryOpen(true)}
                        data-testid="origin-story-toggle"
                      >
                        身世背景
                        <Icon name="arrowRight" size={14} />
                      </button>
                    </div>
                    <p className="field-hint cs-lead">出身决定初始属性、碎灵石、物品、起始法门与出生地，也影响命签的灵根权重。</p>
                    <div className="cs-grid cs-grid--3 cs-grid--origins" role="group" aria-label="出身选择">
                      {ORIGINS.map((origin) => (
                        <button
                          key={origin.id}
                          type="button"
                          className={`cs-choice cs-choice--origin ${originId === origin.id ? 'is-active' : ''}`}
                          aria-pressed={originId === origin.id}
                          onClick={() => changeOrigin(origin.id)}
                          title={origin.subtitle}
                          data-testid={`origin-${origin.id}`}
                        >
                          <span>{origin.name}</span>
                        </button>
                      ))}
                    </div>
                    <div className="cs-detail cs-detail--pin cs-origin-detail" aria-live="polite">
                      <p className="cs-detail-name">
                        <strong>{selectedOrigin.name}</strong>
                        <span>{selectedOrigin.subtitle}</span>
                      </p>
                      <p>
                        <strong>{selectedOrigin.stones}</strong> 碎灵石 · {startRealmText}
                        {selectedOrigin.pathPillCount > 0 ? ` · ${selectedOrigin.pathPillCount} 枚修炼丹` : ''}
                        {selectedOrigin.foundationPills > 0 ? ` · 筑基丹×${selectedOrigin.foundationPills}` : ''}
                      </p>
                      <p>
                        起始法门：<strong>{currentOriginMethod}</strong>
                      </p>
                    </div>
                    {validation.errors.origin && (
                      <p className="field-error" role="alert">
                        {validation.errors.origin}
                      </p>
                    )}
                  </section>
                </div>
              )}

              {originTab === 'origin' && originStoryOpen && (
                <div className="cs-view">
                  <section className="card form-card cs-card cs-story-card" aria-labelledby="origin-story-heading">
                    <div className="cs-head">
                      <h2 id="origin-story-heading" className="section-title">
                        <span className="section-mark" aria-hidden="true" />
                        身世背景
                      </h2>
                      <button
                        type="button"
                        className="btn btn-quiet btn-sm cs-head-btn"
                        onClick={() => setOriginStoryOpen(false)}
                        data-testid="origin-story-back"
                      >
                        <Icon name="arrowLeft" size={14} />
                        返回选择
                      </button>
                    </div>
                    <p className="cs-story-name">
                      {selectedOrigin.name} · {selectedOrigin.subtitle}
                    </p>
                    <div className="long-text cs-story-text">{selectedOrigin.background}</div>
                    {noRoot && (
                      <p className="aside-note cs-note">
                        <Icon name="leaf" size={14} /> 无灵根：将以「淬体诀」以体入道；宗门弟子会成为外门杂役，从凡人起步。
                      </p>
                    )}
                  </section>
                </div>
              )}

              {originTab === 'birthplace' && (
                <div className="cs-view">
                  <section className="card form-card cs-card" aria-labelledby="birthplace-heading">
                    <h2 id="birthplace-heading" className="section-title">
                      <span className="section-mark" aria-hidden="true" />
                      出生地
                    </h2>
                    <p className="field-hint cs-lead">不同地域灵气浓度不同，会影响引气修炼速度。P1 无地图移动，地点为你的初始居所。</p>
                    <div className="birthplace-list cs-birthplace-list" role="group" aria-label="出生地选择">
                      {originPlaces.map((place) => (
                        <button
                          key={place.id}
                          type="button"
                          className={`birthplace-btn ${birthPlaceId === place.id ? 'is-active' : ''}`}
                          aria-pressed={birthPlaceId === place.id}
                          onClick={() => {
                            setBirthPlaceId(place.id);
                            setNextAttempted(false);
                          }}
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
                    {validation.errors.birthplace && (
                      <p className="field-error" role="alert">
                        {validation.errors.birthplace}
                      </p>
                    )}
                    <div className="cs-detail cs-detail--pin cs-origin-summary" aria-label="身世已定">
                      <p className="cs-detail-kicker">身世已定</p>
                      <p className="cs-fact-line">
                        <span>初始碎灵石</span>
                        <strong>{selectedOrigin.stones}</strong>
                      </p>
                      <p className="cs-fact-line">
                        <span>起始境界</span>
                        <strong>{realmLabelForOrigin(originId)}</strong>
                      </p>
                      <p className="cs-fact-line">
                        <span>起始法门</span>
                        <strong>{currentOriginMethod}</strong>
                      </p>
                      <p className="cs-fact-line">
                        <span>出生地灵气</span>
                        <strong>
                          {originPlaces.find((p) => p.id === birthPlaceId)?.qiLevel} 阶 · ×
                          {(originPlaces.find((p) => p.id === birthPlaceId)?.qiMult ?? 1).toFixed(2)}
                        </strong>
                      </p>
                    </div>
                  </section>
                </div>
              )}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="screen-tabs creation-deck">
            <div className="screen-tabbar" role="tablist" aria-label="命格模式">
              <button
                type="button"
                role="tab"
                id="creation-tab-fate"
                aria-selected={mode === 'standard'}
                aria-controls="creation-panel-fate"
                className={`screen-tab ${mode === 'standard' ? 'is-active' : ''}`}
                onClick={() => switchMode('standard')}
                data-testid="mode-standard"
              >
                <span>标准命签</span>
              </button>
              <button
                type="button"
                role="tab"
                id="creation-tab-free"
                aria-selected={mode === 'free'}
                aria-controls="creation-panel-free"
                className={`screen-tab ${mode === 'free' ? 'is-active' : ''}`}
                onClick={() => switchMode('free')}
                data-testid="mode-free"
              >
                <span>自由命格</span>
              </button>
            </div>

            <div
              className="screen-tab-panel creation-panel"
              role="tabpanel"
              id={mode === 'standard' ? 'creation-panel-fate' : 'creation-panel-free'}
              aria-labelledby={mode === 'standard' ? 'creation-tab-fate' : 'creation-tab-free'}
            >
              {mode === 'standard' && (
                <div className="cs-view">
                  <section className="card form-card cs-card cs-fate-card" aria-labelledby="fate-heading">
                    <div className="cs-head">
                      <h2 id="fate-heading" className="section-title">
                        <span className="section-mark" aria-hidden="true" />
                        命格三签
                      </h2>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm cs-head-btn"
                        onClick={() => {
                          setFateNonce((value) => value + 1);
                          setSelectedCard(0);
                          setNextAttempted(false);
                        }}
                        data-testid="reroll-fate"
                      >
                        <Icon name="reset" size={14} />
                        重求命签
                      </button>
                    </div>
                    <p className="field-hint cs-lead">三签择一。灵根品质与体质决定修行起点；整组可重求，不消耗资源。</p>
                    <div className="fate-grid cs-fate-grid" role="group" aria-label="命签选择">
                      {fateCards.map((card, index) => {
                        const root = ROOT_TYPE_BY_ID[card.rootTypeId];
                        const quality = card.rootQualityId ? ROOT_QUALITY_LABELS[card.rootQualityId] : '无品阶';
                        const physique = PHYSIQUES.find((item) => item.id === card.physiqueId)!;
                        const active = safeCardIndex === index;
                        return (
                          <button
                            key={card.id}
                            type="button"
                            className={`fate-card cs-fate-tile ${active ? 'is-active' : ''}`}
                            aria-pressed={active}
                            onClick={() => {
                              setSelectedCard(index);
                              setNextAttempted(false);
                            }}
                            data-testid={`fate-card-${index}`}
                          >
                            <span className="fate-card-head">
                              <span className="fate-card-name">{FATE_SIGNS[index]}</span>
                              <span className="fate-card-check">{active && <Icon name="check" size={13} />}</span>
                            </span>
                            <span className="fate-card-root">{root.name}</span>
                            <span className="fate-card-quality">{quality}</span>
                            <span className="fate-card-line">五行：{formatElements(card.elements, card.specialElement)}</span>
                            <span className="fate-card-line">体质：{physique.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    {selectedFate && (
                      <div className="cs-detail cs-detail--pin cs-fate-detail" aria-live="polite">
                        <p className="cs-detail-name">
                          <strong>
                            {FATE_SIGNS[safeCardIndex]} · {ROOT_TYPE_BY_ID[selectedFate.rootTypeId].name}
                            {selectedFate.rootQualityId ? ` · ${ROOT_QUALITY_LABELS[selectedFate.rootQualityId]}` : ''}
                          </strong>
                          <span>
                            {selectedFate.rootTypeId === 'none'
                              ? '无品阶'
                              : `灵根效率 ×${(
                                  ROOT_TYPE_BY_ID[selectedFate.rootTypeId].efficiency *
                                  (selectedFate.rootQualityId ? QUALITY_MULTIPLIER[selectedFate.rootQualityId] : 1)
                                ).toFixed(2)}`}
                          </span>
                        </p>
                        <p>
                          五行：{formatElements(selectedFate.elements, selectedFate.specialElement)} · 体质：
                          <strong>{PHYSIQUES.find((p) => p.id === selectedFate.physiqueId)?.name}</strong>
                        </p>
                        <p>{PHYSIQUES.find((p) => p.id === selectedFate.physiqueId)?.description}</p>
                        {selectedFate.rootTypeId === 'none' && <p className="cs-fate-note">以体入道 · 初始法门为淬体诀</p>}
                      </div>
                    )}
                    {validation.errors.fate && (
                      <p className="field-error" role="alert">
                        {validation.errors.fate}
                      </p>
                    )}
                  </section>
                </div>
              )}

              {mode === 'free' && (
                <div className="cs-view cs-free-view" data-testid={freePage === 0 ? 'free-page-root' : 'free-page-body'}>
                  <section className="card form-card cs-card cs-free-card">
                    {freePage === 0 ? (
                      <>
                        <div className="cs-head">
                          <h2 className="section-title">
                            <span className="section-mark" aria-hidden="true" />
                            自由命格 · 灵根
                          </h2>
                          <span className="cs-head-note">第 1 / 2 页</span>
                        </div>
                        <div className="cs-block">
                          <h3 className="subheading cs-subheading">灵根类型</h3>
                          <div className="chip-grid cs-grid cs-grid--3 cs-grid--roots" role="group" aria-label="自由命格：灵根类型">
                            {Object.values(ROOT_TYPE_BY_ID).map((root) => (
                              <button
                                key={root.id}
                                type="button"
                                className={`cs-choice ${freeRoot.typeId === root.id ? 'is-active' : ''}`}
                                aria-pressed={freeRoot.typeId === root.id}
                                onClick={() => chooseFreeRoot(root.id)}
                                data-testid={`free-root-${root.id}`}
                              >
                                {root.name}
                              </button>
                            ))}
                          </div>
                          <p className="field-hint cs-root-tradeoff">{ROOT_TYPE_BY_ID[freeRoot.typeId].tradeoff}</p>
                        </div>
                        <div className="cs-elements-row">
                          <div className="cs-elements-main">
                            <h3 className="subheading cs-subheading">五行 / 异种</h3>
                            <p className="free-elements cs-elements">
                              {freeRoot.typeId === 'none' ? '无（以体入道）' : formatElements(freeRoot.elements, freeRoot.specialElement)}
                            </p>
                          </div>
                          {freeRoot.typeId !== 'none' && (
                            <button
                              type="button"
                              className="btn btn-quiet btn-sm cs-reroll"
                              onClick={rerollFreeElements}
                              data-testid="free-reroll-elements"
                            >
                              <Icon name="reset" size={14} />
                              重掷五行
                            </button>
                          )}
                        </div>
                        {validation.errors.fate && (
                          <p className="field-error" role="alert">
                            {validation.errors.fate}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="cs-head">
                          <h2 className="section-title">
                            <span className="section-mark" aria-hidden="true" />
                            自由命格 · 品质与体质
                          </h2>
                          <span className="cs-head-note">第 2 / 2 页</span>
                        </div>
                        {freeRoot.typeId !== 'none' ? (
                          <div className="cs-block cs-block--tight">
                            <h3 className="subheading cs-subheading">灵根品质</h3>
                            <div className="cs-quality-row" role="group" aria-label="自由命格：灵根品质">
                              {ROOT_QUALITIES.map((quality) => {
                                const allowed = allowedQualitiesForRoot(freeRoot.typeId).some((item) => item.id === quality.id);
                                return (
                                  <button
                                    key={quality.id}
                                    type="button"
                                    className={`cs-quality ${freeRoot.qualityId === quality.id ? 'is-active' : ''}`}
                                    aria-pressed={freeRoot.qualityId === quality.id}
                                    disabled={!allowed}
                                    title={!allowed ? '不满足最低品质要求' : quality.description}
                                    onClick={() => {
                                      setFreeRoot((prev) => ({ ...prev, qualityId: quality.id }));
                                      setNextAttempted(false);
                                    }}
                                    data-testid={`free-quality-${quality.id}`}
                                  >
                                    <span className="cs-quality-name">{quality.name}</span>
                                    <span className="cs-quality-mult">×{quality.multiplier.toFixed(2)}</span>
                                  </button>
                                );
                              })}
                            </div>
                            <p className="field-hint">天灵根与变异灵根至少上品；混沌灵根至少极品；无灵根不设品阶。</p>
                          </div>
                        ) : (
                          <p className="field-hint cs-lead">无灵根不设品阶：以体入道，初始法门为淬体诀。</p>
                        )}
                        <div className="cs-block cs-block--tight">
                          <h3 className="subheading cs-subheading">体质</h3>
                          <div className="chip-grid cs-grid cs-grid--5 cs-grid--physiques" role="group" aria-label="自由命格：体质">
                            {PHYSIQUES.map((physique) => (
                              <button
                                key={physique.id}
                                type="button"
                                className={`cs-choice ${freePhysique === physique.id ? 'is-active' : ''}`}
                                aria-pressed={freePhysique === physique.id}
                                onClick={() => {
                                  setFreePhysique(physique.id);
                                  setNextAttempted(false);
                                }}
                                title={physique.description}
                                data-testid={`free-physique-${physique.id}`}
                              >
                                <span>{physique.name}</span>
                              </button>
                            ))}
                          </div>
                          <p className="field-hint cs-physique-desc">{selectedPhysique.description}</p>
                        </div>
                        {!noRoot && (
                          <p className="free-route-note cs-route-note">
                            <Icon name="sparkle" size={14} />
                            <span>
                              当前出身对应法门：{ORIGIN_BY_ID[originId].name} · {methodNameFor(originId, birthPlaceId)}
                              （以入世预览为准）。
                            </span>
                          </p>
                        )}
                        {validation.errors.fate && (
                          <p className="field-error" role="alert">
                            {validation.errors.fate}
                          </p>
                        )}
                      </>
                    )}
                  </section>
                  <Pager
                    page={freePage}
                    total={2}
                    onChange={(next) => {
                      setFreePage(next === 1 ? 1 : 0);
                    }}
                    label="自由命格分页"
                    testId="free-pager"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="screen-tabs creation-deck">
            <div className="screen-tabbar" role="tablist" aria-label="定命分区">
              <button
                type="button"
                role="tab"
                id="creation-tab-alloc"
                aria-selected={finalTab === 'alloc'}
                aria-controls="creation-panel-alloc"
                className={`screen-tab ${finalTab === 'alloc' ? 'is-active' : ''}`}
                onClick={() => selectFinalTab('alloc')}
                data-testid="screen-tab-alloc"
              >
                <span>分配属性</span>
              </button>
              <button
                type="button"
                role="tab"
                id="creation-tab-preview"
                aria-selected={finalTab === 'preview'}
                aria-controls="creation-panel-preview"
                className={`screen-tab ${finalTab === 'preview' ? 'is-active' : ''}`}
                onClick={() => selectFinalTab('preview')}
                data-testid="screen-tab-preview"
              >
                <span>入世预览</span>
              </button>
            </div>

            <div
              className="screen-tab-panel creation-panel"
              role="tabpanel"
              id={`creation-panel-${finalTab}`}
              aria-labelledby={`creation-tab-${finalTab}`}
            >
              {finalTab === 'alloc' && (
                <div className="cs-view">
                  <section className="card form-card cs-card cs-alloc-card" aria-label="自由属性分配">
                    <div className="cs-alloc-top">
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
                      <button
                        type="button"
                        className="btn btn-quiet btn-sm cs-restore"
                        onClick={() => {
                          setAllocations(defaultAllocations(age));
                          setNextAttempted(false);
                        }}
                      >
                        <Icon name="reset" size={14} />
                        恢复推荐
                      </button>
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
                    {validation.errors.attributes ? (
                      <p className="field-error" role="alert">
                        {validation.errors.attributes}
                      </p>
                    ) : (
                      <p className="field-hint cs-alloc-hint">
                        {ageBonus > 0 ? `年龄加成 +${ageBonus} 点已计入、+${ageBonus * 100} 灵石；` : ''}
                        主属性各 8 起，单项最多 +7（上限 15），再叠出身/体质/性格/风仪修正。
                      </p>
                    )}
                  </section>
                </div>
              )}

              {finalTab === 'preview' && !destinyStoryOpen && (
                <div className="cs-view">
                  <section className="card form-card cs-card cs-preview-card" aria-labelledby="preview-heading">
                    <div className="cs-head">
                      <h2 id="preview-heading" className="section-title">
                        <span className="section-mark" aria-hidden="true" />
                        已定命途
                      </h2>
                      {preview && (
                        <button
                          type="button"
                          className="btn btn-quiet btn-sm cs-head-btn"
                          onClick={() => setDestinyStoryOpen(true)}
                          data-testid="destiny-story-toggle"
                        >
                          命途背景
                          <Icon name="arrowRight" size={14} />
                        </button>
                      )}
                    </div>

                    {preview ? (
                      <div className="confirm-summary cs-preview-body">
                        <div className="confirm-identity cs-confirm-identity">
                          <Seal>{name.trim().slice(0, 1) || '命'}</Seal>
                          <div>
                            <p className="confirm-name">{name.trim()}</p>
                            <p className="confirm-sub">
                              {preview.originLabel} · {preview.affiliation} · {preview.birthPlace.name}
                            </p>
                          </div>
                        </div>

                        <dl className="preview-grid cs-preview-grid">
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

                        <div className="preview-attr-grid cs-preview-attrs">
                          {ATTRIBUTE_KEYS.map((key) => (
                            <div key={key} className="preview-attr">
                              <span>{ATTRIBUTE_LABELS[key]}</span>
                              <strong>{preview.attributes[key]}</strong>
                            </div>
                          ))}
                        </div>

                        <div className="preview-items cs-preview-items">
                          <span className="preview-label">行囊</span>
                          <div className="chip-row cs-preview-chips">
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

                        <div className="cs-facts">
                          <span>
                            自由点 <strong>{freeTotal}</strong>
                          </span>
                          <span>
                            寿元 <strong>{preview.startRealm === 'qi_refining' ? 120 : 80} 年</strong>
                          </span>
                          <span>
                            地点灵气 <strong>×{preview.birthPlace.qiMult.toFixed(2)}</strong>
                          </span>
                        </div>

                        <p className="field-hint cs-preview-warn">
                          此命将写入本地命簿；确认后无法回到这一步修改，但可另启新一世。
                        </p>

                        {validation.ok ? (
                          <div className="inline-ok cs-verdict">
                            <Icon name="check" size={15} /> 命簿校验通过，可以入世。
                          </div>
                        ) : (
                          <div className="inline-warning cs-verdict">
                            <Icon name="warning" size={15} />
                            <span>{confirmBlockedMessage}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="inline-warning cs-verdict" role="alert">
                        <Icon name="warning" size={15} />
                        <span>{confirmBlockedMessage ?? '请先完成自由属性分配，命途预览才会显现。'}</span>
                      </div>
                    )}
                  </section>
                </div>
              )}

              {finalTab === 'preview' && destinyStoryOpen && (
                <div className="cs-view">
                  <section className="card form-card cs-card cs-story-card" aria-labelledby="destiny-story-heading">
                    <div className="cs-head">
                      <h2 id="destiny-story-heading" className="section-title">
                        <span className="section-mark" aria-hidden="true" />
                        命途背景
                      </h2>
                      <button
                        type="button"
                        className="btn btn-quiet btn-sm cs-head-btn"
                        onClick={() => setDestinyStoryOpen(false)}
                        data-testid="destiny-story-back"
                      >
                        <Icon name="arrowLeft" size={14} />
                        返回预览
                      </button>
                    </div>
                    {preview ? (
                      <>
                        <p className="cs-story-name">
                          {name.trim()} · {preview.originLabel} · {preview.affiliation} · {preview.birthPlace.name}
                        </p>
                        <div className="long-text cs-story-text">{preview.background}</div>
                        <p className="aside-note cs-note">
                          <Icon name="leaf" size={14} /> {preview.method.description}
                        </p>
                      </>
                    ) : (
                      <div className="inline-warning cs-verdict" role="alert">
                        <Icon name="warning" size={15} />
                        <span>{confirmBlockedMessage ?? '请先完成自由属性分配，命途背景才会显现。'}</span>
                      </div>
                    )}
                  </section>
                </div>
              )}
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
            {footerHint && (
              <span className="creation-footer-hint" id="creation-footer-hint" aria-live="polite">
                {footerHint}
              </span>
            )}
            {step > 1 && (
              <button type="button" className="btn btn-secondary" onClick={goBack} disabled={busy} data-testid="prev-step">
                <Icon name="arrowLeft" size={16} />
                上一步
              </button>
            )}
            {step < 4 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={goNext}
                disabled={busy}
                aria-describedby={footerHint ? 'creation-footer-hint' : undefined}
                data-testid="next-step"
              >
                下一步
                <Icon name="arrowRight" size={16} />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => void submit()}
                disabled={!validation.ok || busy}
                title={confirmBlockedMessage ?? undefined}
                data-testid="confirm-creation"
              >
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
