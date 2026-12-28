import { describe, it, expect } from 'vitest'
import { resolveContractEmployerMatch } from '@/lib/employerMatch'
import {
  applyParentCbaSeedToDraft,
  buildLocalCitedFallbackAnswer,
  daysUntilContractExpiry,
  extractAnnualIncreasesFromText,
  extractParentCbaDefaults,
  findDuplicateMasterContract,
  findMatchingAnnualIncrease,
  findScheduledColaForRateSheet,
  formatClauseCitation,
  matchMasterContract,
  mergeParsedDraftIntoExistingContract,
  normalizeAnnualIncreases,
  normalizeClauses,
  parseRawTextPages,
  searchRawContractText,
  selectRelevantClauses,
  type MasterContractRecord,
  type RateSheetSeedableDraft,
} from '@/lib/masterContracts'

describe('Master Contracts (CBA) Clause & Citation Helpers', () => {
  const sampleClauses = normalizeClauses([
    {
      article: 'Article 4',
      section: 'Section 4.1',
      heading: 'Overtime & Double Time',
      category: 'Overtime',
      text: 'Time and one-half (1.5x) applies after 8 straight-time hours. Double time (2x) applies after 12 hours and between 12:00 AM and 7:00 AM.',
    },
    {
      article: 'Article 6',
      section: 'Section 6.2',
      heading: 'Meal Breaks & Penalties',
      category: 'Meals',
      text: 'A meal break must be provided after no more than five (5) consecutive hours of work, or meal penalty applies until released.',
    },
    {
      article: 'Article 7',
      section: 'Section 7.1',
      heading: 'Turnaround',
      category: 'Turnaround',
      text: 'Employees shall receive an eight (8) hour rest period between calls.',
    },
  ])

  it('normalizes clauses cleanly including page numbers and formats citations with article, section, page, and heading', () => {
    expect(sampleClauses).toHaveLength(3)
    expect(formatClauseCitation(sampleClauses[0])).toBe(
      'Article 4, Section 4.1 — Overtime & Double Time'
    )
    const paged = normalizeClauses([
      {
        article: 'Article 6',
        section: 'Section 6.2',
        heading: 'Meal Breaks & Penalties',
        page: 14,
        text: 'Meal break after 5 hours.',
      },
    ])
    expect(paged[0].page).toBe(14)
    expect(formatClauseCitation(paged[0])).toBe(
      'Article 6, Section 6.2 (p. 14) — Meal Breaks & Penalties'
    )
    expect(normalizeClauses([null, { heading: '', text: '' }])).toEqual([])
  })

  it('resolves known employers from DBA/parenthetical names, acronyms, title, or opening text without false Multi-Employer fallback', () => {
    const employers = [
      { id: 'emp-ln', legal_name: 'Live Nation' },
      { id: 'emp-sjcc', legal_name: 'San Jose Convention Center' },
      { id: 'emp-enc', legal_name: 'Encore Global' },
    ]

    const dbaHit = resolveContractEmployerMatch({
      detectedEmployerName: 'Live Nation Entertainment, Inc. (dba Shoreline)',
      employers,
    })
    expect(dbaHit.matched_employer_id).toBe('emp-ln')
    expect(dbaHit.is_multi_employer).toBe(false)

    const acronymHit = resolveContractEmployerMatch({
      detectedEmployerName: 'SJCC',
      employers,
    })
    expect(acronymHit.matched_employer_id).toBe('emp-sjcc')

    const titleFallbackHit = resolveContractEmployerMatch({
      detectedEmployerName: 'Multi-Employer / Area Agreement',
      contractTitle: 'Encore Global Collective Bargaining Agreement 2026-2029',
      documentText: 'Agreement between Encore Global and the Union covering AV production work.',
      employers,
    })
    expect(titleFallbackHit.matched_employer_id).toBe('emp-enc')
    expect(titleFallbackHit.is_multi_employer).toBe(false)
  })

  it('ranks relevant clauses via synonym expansion for steward questions', () => {
    const mealHits = selectRelevantClauses(sampleClauses, 'When does lunch penalty trigger?', 2)
    expect(mealHits[0].article).toBe('Article 6')

    const nightHits = selectRelevantClauses(sampleClauses, 'What is the midnight DT window?', 2)
    expect(nightHits[0].article).toBe('Article 4')

    const taHits = selectRelevantClauses(sampleClauses, 'How many rest hours between shifts?', 2)
    expect(taHits[0].article).toBe('Article 7')
  })

  it('builds a deterministic cited fallback answer when cloud AI is unavailable', () => {
    const res = buildLocalCitedFallbackAnswer({
      question: 'When does meal penalty apply?',
      clauses: sampleClauses,
      rulesJson: { meal_penalty_after_hours: 5, overnight_dt_start: '00:00', overnight_dt_end: '07:00' },
      contractTitle: 'Convention Center Master CBA 2026-2029',
    })
    expect(res.citations.length).toBeGreaterThan(0)
    expect(res.citations[0].article).toBe('Article 6')
    expect(res.answer).toContain('Article 6, Section 6.2')
    expect(res.answer).toContain('Meal window: 5h')
  })

  it('calculates remaining days until CBA expiration', () => {
    const future = new Date(Date.now() + 100 * 86400000).toISOString().slice(0, 10)
    const days = daysUntilContractExpiry(future)
    expect(days).not.toBeNull()
    expect(days!).toBeGreaterThanOrEqual(99)
    expect(days!).toBeLessThanOrEqual(101)
    expect(daysUntilContractExpiry(null)).toBeNull()
  })

  it('normalizes, extracts, and matches multi-year annual wage/COLA schedules for Clone + COLA', () => {
    const normalized = normalizeAnnualIncreases([
      { effective_date: '2028-01-01', year_label: '2028', percent: '4%', notes: '4% CPI-U latest index' },
      { effective_date: '2027-01-01', year_label: '2027', percent: 3.5, notes: '3.5% general wage increase' },
    ])
    expect(normalized).toHaveLength(2)
    expect(normalized[0]).toMatchObject({ effective_date: '2027-01-01', percent: 3.5, cpi_mode: 'FIXED' })
    expect(normalized[1]).toMatchObject({ effective_date: '2028-01-01', percent: 4, cpi_mode: 'CPI_LATEST' })

    expect(findMatchingAnnualIncrease(normalized, '2027-01-01')?.percent).toBe(3.5)
    expect(findMatchingAnnualIncrease(normalized, '2027-07-01')?.percent).toBe(3.5)
    expect(findMatchingAnnualIncrease(normalized, '2028-01-01')?.cpi_mode).toBe('CPI_LATEST')
    expect(findMatchingAnnualIncrease(normalized, '2030-01-01')).toBeNull()

    const extracted = extractAnnualIncreasesFromText(
      'Effective January 1, 2027: 3.5% general wage increase.\nEffective 2028-01-01: 4% COLA based on prior year CPI.\nEffective 2027-01-01: Flex Plan contribution 11%.\nEffective 2027-01-01: Health & Welfare increases to 14%.\nEffective 2027-01-01: 401k employer contribution 6%.\nEffective 2027-01-01: Working dues 4%.'
    )
    expect(extracted).toHaveLength(2)
    expect(extracted[0]).toMatchObject({ effective_date: '2027-01-01', percent: 3.5 })
    expect(extracted[1]).toMatchObject({ effective_date: '2028-01-01', percent: 4, cpi_mode: 'CPI_PREVIOUS' })

    const filteredNormalized = normalizeAnnualIncreases([
      { effective_date: '2027-01-01', year_label: '2027', percent: 3.5, notes: '3.5% general wage increase' },
      { effective_date: '2027-01-01', year_label: '2027', percent: 11, notes: 'Flex Plan contribution' },
      { effective_date: '2027-01-01', year_label: '2027', percent: 14, notes: 'Flex Plan 14% of gross wages' },
      { effective_date: '2027-01-01', year_label: '2027', percent: 14, notes: 'Health & Welfare 14% of wages' },
      { effective_date: '2027-01-01', year_label: '2027', percent: 6, notes: '401(k) 6% of gross wages' },
      { effective_date: '2027-01-01', year_label: '2027', percent: 4, notes: 'Working dues 4% of gross wages' },
      { effective_date: '2027-01-01', year_label: '2027', percent: 10, notes: 'Vacation pay 10% of wages' },
    ])
    expect(filteredNormalized).toHaveLength(1)
    expect(filteredNormalized[0].percent).toBe(3.5)
  })

  it('extracts baseline rules, benefit percentages, employer, and term dates from Parent CBA default_rules_json', () => {
    const parentCba = {
      id: 'mc-1',
      title: 'Convention Center Master CBA 2026-2029',
      employer_id: 'emp-100',
      contract_start_date: '2026-01-01',
      contract_end_date: '2028-12-31',
      default_rules_json: {
        overnight_dt_start: '00:00',
        overnight_dt_end: '08:00',
        daily_ot_after_hours: 8,
        daily_dt_after_hours: 12,
        meal_penalty_after_hours: 5,
        turnaround_hours: 10,
        min_call_hours: 4,
        vac_plan_rate: 10, // whole percent normalized to decimal
        flex_rate: '8%',
        ret_plan_rate: 0.06,
        dues_rate: 0.04,
      },
      annual_increases_json: [
        { effective_date: '2027-01-01', year_label: '2027', percent: 3.5, cpi_mode: 'FIXED' },
      ],
      is_test: false,
    }

    const defaults = extractParentCbaDefaults(parentCba)
    expect(defaults.employer_id).toBe('emp-100')
    expect(defaults.contract_start_date).toBe('2026-01-01')
    expect(defaults.contract_end_date).toBe('2028-12-31')
    expect(defaults.min_call_hours).toBe(4)
    expect(defaults.meal_penalty_trigger_hours).toBe(5)
    expect(defaults.turnaround_window_hours).toBe(10)
    expect(defaults.rules).toMatchObject({
      overnight_dt_start: '00:00',
      overnight_dt_end: '08:00',
      daily_ot_after_hours: 8,
      daily_dt_after_hours: 12,
    })
    // Benefit keys stay mapped to top-level benefits rather than duplicating in rules_json
    expect(defaults.rules).not.toHaveProperty('vac_plan_rate')
    expect(defaults.benefits).toEqual({
      vac_plan_rate: 0.1,
      flex_plan_rate: 0.08,
      ret_plan_rate: 0.06,
      dues_rate: 0.04,
    })
  })

  it('matches Parent Master CBA by explicit ID, employer_id, or title while ignoring test CBAs', () => {
    const cbas = [
      {
        id: 'mc-test',
        title: 'zzzzz_Convention Center Master CBA',
        employer_id: 'emp-1',
        contract_start_date: '2026-01-01',
        contract_end_date: '2029-12-31',
        is_test: true,
      },
      {
        id: 'mc-cc',
        title: 'Convention Center Master CBA 2026-2029',
        employer_id: 'emp-1',
        contract_start_date: '2026-01-01',
        contract_end_date: '2029-12-31',
        is_test: false,
      },
      {
        id: 'mc-arena',
        title: 'Civic Arena Production Agreement 2025-2028',
        employer_id: 'emp-2',
        contract_start_date: '2025-01-01',
        contract_end_date: '2028-12-31',
        is_test: false,
      },
    ]

    expect(
      matchMasterContract({
        masterContracts: cbas,
        matchedEmployerId: 'emp-1',
        contractName: 'Convention Center 2027',
      })
    ).toMatchObject({ matched: { id: 'mc-cc' }, confidence: 'employer' })

    expect(
      matchMasterContract({
        masterContracts: cbas,
        contractName: 'Civic Arena Class A 2027',
      })
    ).toMatchObject({ matched: { id: 'mc-arena' }, confidence: 'title' })

    expect(
      matchMasterContract({
        masterContracts: cbas,
        explicitParentContractId: 'mc-test',
      })
    ).toMatchObject({ matched: { id: 'mc-test' }, confidence: 'explicit' })
  })

  it('seeds initial rate sheet draft from Parent CBA while preserving explicit PDF/user overrides and supporting CBA switching', () => {
    const cbaA = {
      id: 'mc-a',
      title: 'Alpha Master CBA',
      employer_id: 'emp-a',
      contract_start_date: '2026-01-01',
      contract_end_date: '2028-12-31',
      default_rules_json: {
        overnight_dt_start: '00:00',
        overnight_dt_end: '07:00',
        meal_penalty_after_hours: 5,
        min_call_hours: 4,
        vac_plan_rate: 0.1,
        flex_plan_rate: 0.08,
        ret_plan_rate: 0.06,
        dues_rate: 0.04,
      },
      annual_increases_json: [
        { effective_date: '2027-01-01', year_label: '2027', percent: 3.25, cpi_mode: 'FIXED' },
      ],
    }

    const cbaB = {
      id: 'mc-b',
      title: 'Beta Master CBA',
      employer_id: 'emp-b',
      contract_start_date: '2027-01-01',
      contract_end_date: '2029-12-31',
      default_rules_json: {
        overnight_dt_start: '00:00',
        overnight_dt_end: '08:00',
        meal_penalty_after_hours: 6,
        min_call_hours: 4,
        vac_plan_rate: 0.09,
        flex_plan_rate: 0.07,
        dues_rate: 0.035,
      },
    }

    // 1. Fresh draft with placeholder dates gets fully seeded from Alpha
    const freshDraft: RateSheetSeedableDraft = {
      employer_id: '',
      parent_contract_id: null,
      contract_start_date: '2026-12-26',
      contract_end_date: '2027-12-26',
      rules_json: {},
      parsing_rules: {},
      _isDefaultDates: true,
    }
    const { nextSheet: seededFromA } = applyParentCbaSeedToDraft(freshDraft, cbaA)
    expect(seededFromA.employer_id).toBe('emp-a')
    expect(seededFromA.contract_start_date).toBe('2026-01-01')
    expect(seededFromA.contract_end_date).toBe('2028-12-31')
    expect(seededFromA.vac_plan_rate).toBe(0.1)
    expect(seededFromA.flex_plan_rate).toBe(0.08)
    expect(seededFromA.ret_plan_rate).toBe(0.06)
    expect(seededFromA.dues_rate).toBe(0.04)
    expect(seededFromA.rules_json).toMatchObject({
      overnight_dt_end: '07:00',
      meal_penalty_after_hours: 5,
    })

    // 2. Simulate user explicitly editing vac_plan_rate & meal_penalty_after_hours, then switching to Beta
    const userEdited = {
      ...seededFromA,
      vac_plan_rate: 0.12,
      _seededFieldKeys: (seededFromA._seededFieldKeys || []).filter((k) => k !== 'vac_plan_rate'),
      rules_json: { ...(seededFromA.rules_json as Record<string, unknown>), meal_penalty_after_hours: 4.5 },
      _explicitRuleKeys: ['meal_penalty_after_hours'],
      _seededRuleKeys: (seededFromA._seededRuleKeys || []).filter((k) => k !== 'meal_penalty_after_hours'),
    }
    const { nextSheet: switchedToB } = applyParentCbaSeedToDraft(userEdited, cbaB)
    // User's explicit edits win
    expect(switchedToB.vac_plan_rate).toBe(0.12)
    expect((switchedToB.rules_json as Record<string, unknown>).meal_penalty_after_hours).toBe(4.5)
    // Previously auto-seeded fields update cleanly to Beta
    expect(switchedToB.employer_id).toBe('emp-b')
    expect(switchedToB.flex_plan_rate).toBe(0.07)
    expect(switchedToB.dues_rate).toBe(0.035)
    expect(switchedToB.contract_start_date).toBe('2027-01-01')
    expect((switchedToB.rules_json as Record<string, unknown>).overnight_dt_end).toBe('08:00')

    // 3. Scheduled COLA resolution matches by effective start date or year in rate sheet name
    expect(
      findScheduledColaForRateSheet(cbaA, { contract_start_date: '2027-04-01' })?.percent
    ).toBe(3.25)
    expect(
      findScheduledColaForRateSheet(cbaA, { contract_name: 'Alpha Convention 2027' })?.percent
    ).toBe(3.25)
    expect(
      findScheduledColaForRateSheet(cbaA, { contract_start_date: '2026-01-01' })
    ).toBeNull()
  })

  it('searches full untruncated raw_text with [Page X] markers and synonym expansion for 6th/7th consecutive day rules', () => {
    const fullRawText = `[Page 1]
COLLECTIVE BARGAINING AGREEMENT
Article 1 - Recognition

[Page 14]
Article 8 - Consecutive Workdays & Workweek
Section 8.3 Sixth and Seventh Consecutive Days
All work performed on the sixth (6th) consecutive workday in a workweek shall be paid at time and one-half (1.5x).
All work performed on the seventh (7th) consecutive workday shall be paid at double time (2x).

[Page 22]
Article 12 - Meal Periods
A meal break must be provided no later than five (5) hours after start of call, or meal penalty applies.`

    const pages = parseRawTextPages(fullRawText)
    expect(pages).toHaveLength(3)
    expect(pages[1].page).toBe(14)

    // Synonym queries ("6th day", "sixth consecutive", "7 days in a row") all surface Page 14!
    const hits6th = searchRawContractText(fullRawText, 'What is the 6th day pay rule?')
    expect(hits6th.length).toBeGreaterThan(0)
    expect(hits6th[0].page).toBe(14)
    expect(hits6th[0].text).toContain('1.5x')

    const hits7Row = searchRawContractText(fullRawText, 'What happens if crew works 7 days in a row?')
    expect(hits7Row.length).toBeGreaterThan(0)
    expect(hits7Row[0].page).toBe(14)
    expect(hits7Row[0].text).toContain('2x')

    // Local cited fallback also finds raw_text provisions even when clauses_json is empty
    const fallback = buildLocalCitedFallbackAnswer({
      question: 'What is the sixth consecutive day multiplier?',
      clauses: [],
      rawText: fullRawText,
      contractTitle: 'Test Master CBA',
    })
    expect(fallback.citations.length).toBeGreaterThan(0)
    expect(fallback.citations[0].page).toBe(14)
    expect(fallback.answer).toContain('p. 14')
  })

  it('detects duplicate Master CBAs on normalized title, employer+dates, or pdf_file_name and merges parsed draft onto existing CBA', () => {
    const existing: MasterContractRecord[] = [
      {
        id: 'mc-1',
        local_id: 'loc-1',
        employer_id: 'emp-1',
        title: 'Convention Center Master CBA 2024-2027',
        contract_start_date: '2024-01-01',
        contract_end_date: '2027-12-31',
        clauses_json: [
          { article: 'Article 1', heading: 'Old Scope', text: 'Old text' },
        ],
        default_rules_json: { min_call_hours: 4, daily_ot_after_hours: 8 },
        annual_increases_json: [],
        notes: 'Existing notes',
        raw_text: 'Old raw text',
        pdf_storage_path: 'loc-1/mc-1/convention-2024.pdf',
        pdf_file_name: 'Convention_CBA_2024.pdf',
        is_test: false,
      },
    ]

    // a) Normalized title match (case + whitespace insensitive)
    const byTitle = findDuplicateMasterContract(existing, {
      titles: ['  convention center master cba 2024-2027  '],
      employerId: null,
      startDate: null,
      endDate: null,
      pdfFileName: 'other.pdf',
    })
    expect(byTitle?.contract.id).toBe('mc-1')
    expect(byTitle?.reason).toBe('identical title')

    // b) Same employer_id + same contract_start_date & contract_end_date WITH matching title overlap
    const byEmpDatesSameTitle = findDuplicateMasterContract(existing, {
      titles: ['Executed Collective Bargaining Agreement — Convention Center (2024-2027)'],
      employerId: 'emp-1',
      startDate: '2024-01-01',
      endDate: '2027-12-31',
      pdfFileName: 'different.pdf',
    })
    expect(byEmpDatesSameTitle?.contract.id).toBe('mc-1')
    expect(byEmpDatesSameTitle?.reason).toContain('same employer')

    // Distinct venue contract under the same employer & identical term dates must NOT false-positive
    const existingAeg: MasterContractRecord[] = [
      {
        ...existing[0],
        id: 'mc-aeg-sap',
        employer_id: 'emp-aeg',
        title: 'AEG SAP Center Collective Bargaining Agreement 2022-2027',
        contract_start_date: '2022-01-01',
        contract_end_date: '2027-12-31',
        pdf_file_name: 'AEG_SAP_Center_2022-2027.pdf',
      },
    ]
    const distinctVenueSameEmployer = findDuplicateMasterContract(existingAeg, {
      titles: ['AEG Mountain Winery Collective Bargaining Agreement 2022-2027'],
      employerId: 'emp-aeg',
      startDate: '2022-01-01',
      endDate: '2027-12-31',
      pdfFileName: 'AEG_Mountain_Winery_2022-2027.pdf',
    })
    expect(distinctVenueSameEmployer).toBeNull()

    // Same venue & employer with boilerplate differences still triggers duplicate detection
    const sameVenueBoilerplateVariant = findDuplicateMasterContract(existingAeg, {
      titles: ['Collective Bargaining Agreement Between AEG SAP Center and IATSE Local 99 (Executed 2022-2027)'],
      employerId: 'emp-aeg',
      startDate: '2022-01-01',
      endDate: '2027-12-31',
      pdfFileName: 'SAP_Center_Signed.pdf',
    })
    expect(sameVenueBoilerplateVariant?.contract.id).toBe('mc-aeg-sap')

    // c) Same pdf_file_name when dates match or are empty
    const byPdfBlankDates = findDuplicateMasterContract(existing, {
      titles: ['New Parsed Title'],
      employerId: null,
      startDate: null,
      endDate: null,
      pdfFileName: 'convention_cba_2024.pdf',
    })
    expect(byPdfBlankDates?.contract.id).toBe('mc-1')
    expect(byPdfBlankDates?.reason).toContain('PDF filename')

    // Non-duplicate renewal term with different title & dates does not match
    const renewal = findDuplicateMasterContract(existing, {
      titles: ['Convention Center Master CBA 2028-2031'],
      employerId: 'emp-1',
      startDate: '2028-01-01',
      endDate: '2031-12-31',
      pdfFileName: 'Convention_CBA_2024.pdf',
    })
    expect(renewal).toBeNull()

    // Merge newly parsed draft onto existing record while preserving existing id & storage path
    const parsedDraft: MasterContractRecord = {
      id: '',
      employer_id: 'emp-1',
      title: 'Convention Center Master CBA 2024-2027',
      contract_start_date: '2024-01-01',
      contract_end_date: '2027-12-31',
      clauses_json: [
        { article: 'Article 1', heading: 'Updated Scope', text: 'Updated text' },
        { article: 'Article 2', heading: 'Overtime', text: 'OT after 8h' },
      ],
      default_rules_json: { turnaround_hours: 10 },
      annual_increases_json: [
        { effective_date: '2026-01-01', year_label: '2026', percent: 3.5, cpi_mode: 'FIXED' },
      ],
      notes: 'Updated notes',
      raw_text: 'New full raw text',
      pdf_storage_path: null,
      pdf_file_name: 'Convention_CBA_2024_v2.pdf',
      is_test: false,
    }

    const merged = mergeParsedDraftIntoExistingContract(
      existing[0],
      parsedDraft,
      'Convention_CBA_2024_v2.pdf'
    )
    expect(merged.id).toBe('mc-1')
    expect(merged.pdf_storage_path).toBe('loc-1/mc-1/convention-2024.pdf')
    expect(merged.pdf_file_name).toBe('Convention_CBA_2024_v2.pdf')
    expect(merged.clauses_json).toHaveLength(2)
    expect(merged.annual_increases_json).toHaveLength(1)
    expect(merged.default_rules_json).toMatchObject({
      min_call_hours: 4,
      daily_ot_after_hours: 8,
      turnaround_hours: 10,
    })
  })
})
