import { createDeterministicFingerprint, deepFreeze } from './integrity';
import {
  FEDERAL_W2_2025_AUTHORITIES,
  FEDERAL_W2_2025_RULE_IDS,
  FEDERAL_W2_ACCURACY_ENGINE_ID,
  federalW2AccuracyScenarioEngine,
  type FederalW2AccuracyInput,
} from './federal-w2-accuracy';
import {
  FEDERAL_W2_PHASE2_BASE_SCENARIO_COUNT,
  FEDERAL_W2_PHASE2_BOUNDARY_SCENARIO_COUNT,
  FEDERAL_W2_PHASE2_CROSS_ENGINE_SCENARIO_COUNT,
  FEDERAL_W2_PHASE2_SCENARIO_DRAFTS,
} from './federal-w2-scenario-inputs';
import { runTaxAccuracySuite } from './scenario-runner';
import type {
  TaxAccuracySuiteResult,
  TaxScenario,
  TaxScenarioExpectedResults,
} from './types';

type FinalOutcomeGolden = readonly [
  returnTaxCents: number,
  totalPaymentsCents: number,
  balanceDueCents: number,
  refundCents: number,
];

/**
 * `output` is a SHA-256 hash over the complete, ordered output object. It
 * locks every calculated amount while `final` keeps the return result legible
 * in the generic TAOS scenario report. Changes must update these snapshots
 * deliberately and obtain the package's independent tax-review approval.
 */
interface FederalW2GoldenLock {
  readonly final: FinalOutcomeGolden;
  readonly input: string;
  readonly output: string;
}

export const FEDERAL_W2_PHASE2_GOLDEN_LOCKS: Readonly<Record<string, FederalW2GoldenLock>> = deepFreeze({
  "FED-W2-001": { final: [794900, 900000, 0, 105100], input: "fnv1a-32:b61432a3", output: "89bcf76c5b5eb5e04fbf55c613dcc228361c698b1c81b4fadf70e43c0f50a9cc" },
  "FED-W2-002": { final: [794900, 900000, 0, 105100], input: "fnv1a-32:df2a901a", output: "89bcf76c5b5eb5e04fbf55c613dcc228361c698b1c81b4fadf70e43c0f50a9cc" },
  "FED-W2-003": { final: [1124900, 0, 1124900, 0], input: "fnv1a-32:8d64496f", output: "96e876014aac9f693ed874fbb80d7a42f08cfc8d7c74b0df14c58e18e59caace" },
  "FED-W2-004": { final: [774300, 1000000, 0, 225700], input: "fnv1a-32:b6796268", output: "401e4e51097caf97938d68190bfc55dd579f7b36f88a4bb94c01c84abc76c36b" },
  "FED-W2-005": { final: [2139800, 0, 2139800, 0], input: "fnv1a-32:76db9e9c", output: "b55130c00c11f0cb52d44e7fcef68ed22fbb608877e96c449541e6e6a7837c09" },
  "FED-W2-006": { final: [522500, 0, 522500, 0], input: "fnv1a-32:d4348eac", output: "8c7b162df7ebbf9d1f1e525153e44d0e8d49bde07871d3cf4dc6c90d0b5956db" },
  "FED-W2-007": { final: [684900, 0, 684900, 0], input: "fnv1a-32:03f40714", output: "553934e40dbf971eb2a5f50ff9262bc4e77a5f1f1e0fbf1b42c7f798701323fa" },
  "FED-W2-008": { final: [387150, 0, 387150, 0], input: "fnv1a-32:42431606", output: "08ae8bc05ca32b6bc610fa2ac46a6c5ea4d4c6bcb5fd0b82146fc76ede838d36" },
  "FED-W2-009": { final: [387150, 1000000, 0, 612850], input: "fnv1a-32:a4ff685c", output: "25a91776423f9de984474769dfd03319b9388f8e48d462172e8a1bb8aaf9ebd6" },
  "FED-W2-010": { final: [387150, 100000, 287150, 0], input: "fnv1a-32:a6fa3ce0", output: "272eb7bc06009300a739dde6b6dfa798f067dea602e605055e30308c97900207" },
  "FED-W2-011": { final: [3706700, 148180, 3558520, 0], input: "fnv1a-32:e4c8f453", output: "528b665f0cc12b0343c337a9592c490d94bbb2151b5907ee90a1a01f4e08216e" },
  "FED-W2-012": { final: [3226700, 24180, 3202520, 0], input: "fnv1a-32:e748175b", output: "6157fd43bd65aad06549b5799247708e292de438fe2068aa5c35c2f9104eb05a" },
  "FED-W2-013": { final: [3106700, 0, 3106700, 0], input: "fnv1a-32:1a584b97", output: "4135d7fdc0ceee2908a3f4cc8b32e78a0c03b41f326908deb628680ce6a168f5" },
  "FED-W2-014": { final: [5247300, 458180, 4789120, 0], input: "fnv1a-32:31190eb3", output: "5f827f52c59adab041078d5712c5dc01567ae2e18894cbd0a263018c4c46d36e" },
  "FED-W2-015": { final: [4311400, 36000, 4275400, 0], input: "fnv1a-32:fb4309f0", output: "cda10141506e6b22eb820087224496a167127be4af4f0e6adc570d39a8a30dd6" },
  "FED-W2-016": { final: [4311400, 0, 4311400, 0], input: "fnv1a-32:c2af1ccc", output: "f39055eaf2fd1ee4209e3631b55a1862d2c33cabea8bc195ec565709e10db5e9" },
  "FED-W2-017": { final: [1786700, 0, 1786700, 0], input: "fnv1a-32:8a2c6d2f", output: "580354e6f7ba6ac467d83b418243075c07cf65c3a0da4c3b38b3e4a2761cdd11" },
  "FED-W2-018": { final: [1961606, 0, 1961606, 0], input: "fnv1a-32:7da5947e", output: "836edec8d59cb5602ef14c9139552f58bf04d17aae9e9ec0b050a56b22d386f6" },
  "FED-W2-019": { final: [2112483, 0, 2112483, 0], input: "fnv1a-32:ead38b2b", output: "0845118eb292d7fba330d066b41e3212b45a96aa4670c14c6b54bb92ad30b152" },
  "FED-W2-020": { final: [1714900, 0, 1714900, 0], input: "fnv1a-32:c59e70bb", output: "b82f24e3ac9544a686a3029e1b82cec22a316e6f51b6bc98eb4e05fdffb74c78" },
  "FED-W2-021": { final: [3133076, 0, 3133076, 0], input: "fnv1a-32:c947a9d9", output: "b80d61cc54fa35037a6ba94833b388dabe718293962b9b6d5c1997bed1ffcc2e" },
  "FED-W2-022": { final: [3133100, 0, 3133100, 0], input: "fnv1a-32:190630e5", output: "8681ed338cfdcdd5c7bc7d6752950769eb8df2014ff95ec6d4ee439646b45a59" },
  "FED-W2-023": { final: [3133124, 0, 3133124, 0], input: "fnv1a-32:31151a89", output: "63b15e6e535aad3b255106ba08be0e2fd5e556a56cbc1115bdb93cdc4772f9a7" },
  "FED-W2-024": { final: [3226700, 24180, 3202520, 0], input: "fnv1a-32:47f2c303", output: "6157fd43bd65aad06549b5799247708e292de438fe2068aa5c35c2f9104eb05a" },
  "FED-W2-025": { final: [3706676, 0, 3706676, 0], input: "fnv1a-32:9516766e", output: "755d59a6ee485e6945c21474b0ebfac93dfc107a3a33645238ca49a9d7e968e3" },
  "FED-W2-026": { final: [3706700, 0, 3706700, 0], input: "fnv1a-32:47150f54", output: "9665e105ce270dd6a5d7beb1c2d348e84f02403839e090dc428b17230b5157b0" },
  "FED-W2-027": { final: [3706725, 1, 3706724, 0], input: "fnv1a-32:f9a3cfb7", output: "b87fb74393673bdfbefa0b3b776b3f9a114e02d4a6051f56b876ae9cf0f987c4" },
  "FED-W2-028": { final: [6993475, 90000, 6903475, 0], input: "fnv1a-32:215fa09f", output: "80568001bb30af1ad936c0999b06cc89bd2ee0c0f1f78908d390dd94ce22dd81" },
  "FED-W2-029": { final: [6544025, 90000, 6454025, 0], input: "fnv1a-32:9ad74c8a", output: "ef4ecc6bbb8b47cf7647d84a9c88f7c49ebe758ee6cc2ec726acad26592046fe" },
  "FED-W2-030": { final: [5058400, 0, 5058400, 0], input: "fnv1a-32:c1d32feb", output: "6eadfcee58e332e4ad50ee8b409387066a5c54945a0507cd0b41efced1ecf46f" },
  "FED-W2-031": { final: [904900, 1100000, 0, 195100], input: "fnv1a-32:69d7675a", output: "0bad02eaff6df5cc2682cfdc6504fdf74ca4a61aeb171db7546bf13f8e3c785f" },
  "FED-W2-032": { final: [904900, 1100000, 0, 195100], input: "fnv1a-32:c0a1c54f", output: "0bad02eaff6df5cc2682cfdc6504fdf74ca4a61aeb171db7546bf13f8e3c785f" },
  "FED-W2-033": { final: [1124900, 0, 1124900, 0], input: "fnv1a-32:77ba4f44", output: "96e876014aac9f693ed874fbb80d7a42f08cfc8d7c74b0df14c58e18e59caace" },
  "FED-W2-034": { final: [1124900, 0, 1124900, 0], input: "fnv1a-32:a92b32f9", output: "96e876014aac9f693ed874fbb80d7a42f08cfc8d7c74b0df14c58e18e59caace" },
  "FED-W2-035": { final: [558400, 0, 558400, 0], input: "fnv1a-32:81446f75", output: "d566b3a1806e2e92afab3b82f5448a49db9fef4ca11261d967d09e9ece932757" },
  "FED-W2-036": { final: [3466700, 0, 3466700, 0], input: "fnv1a-32:581c643d", output: "de4cd3f028892f82cdb0110abd59aa34d00de4cbea7375191ab569e50264e73b" },
  "FED-W2-037": { final: [3955700, 9000, 3946700, 0], input: "fnv1a-32:f913902f", output: "60bf1c2d001f1680a63ade0a5d99502cc32a59f0c33a17ab2a7ddea489096a66" },
  "FED-W2-038": { final: [2193780, 0, 2193780, 0], input: "fnv1a-32:b0974399", output: "5911c12cd9827a869a21e8e0473fa6cb2deadd602b60c9200abe7ab684d39c84" },
  "FED-W2-039": { final: [904900, 220000, 684900, 0], input: "fnv1a-32:b57482a8", output: "ae314b5df78607a0c160563f99c0845d598394eefadc98fa9b4958806f2a636e" },
  "FED-W2-040": { final: [1014900, 330000, 684900, 0], input: "fnv1a-32:7f295bec", output: "2aa298b4515d961633c8c6798fa107622af8cdf673c9c089ce9728ee15d1bf1b" },
  "FED-W2-041": { final: [507150, 0, 507150, 0], input: "fnv1a-32:0cfe8190", output: "c1df50568046f8c74a939378dc70a6d5e80147b8fa4846a4ca1d28bc5e502550" },
  "FED-W2-042": { final: [507150, 0, 507150, 0], input: "fnv1a-32:aca61e0d", output: "c1df50568046f8c74a939378dc70a6d5e80147b8fa4846a4ca1d28bc5e502550" },
  "FED-W2-043": { final: [507150, 0, 507150, 0], input: "fnv1a-32:cada3182", output: "c1df50568046f8c74a939378dc70a6d5e80147b8fa4846a4ca1d28bc5e502550" },
  "FED-W2-044": { final: [2986700, 0, 2986700, 0], input: "fnv1a-32:2dd54c11", output: "c58f7fc762a73733f329479acf4afc2ab480c5793d83bc99b140b966b9d59344" },
  "FED-W2-045": { final: [3226700, 0, 3226700, 0], input: "fnv1a-32:f8edd035", output: "e50f4c7f65f2d3aaaddde191b5d8d86410eee06640502899ef775de4e7cea3d1" },
  "FED-W2-046": { final: [3831200, 4500, 3826700, 0], input: "fnv1a-32:6424443e", output: "86df5b0b0b00e0c6d5a68b5005c2b44765573edc827d2038cb0a653739f7fd2f" },
  "FED-W2-047": { final: [507150, 0, 507150, 0], input: "fnv1a-32:c373c646", output: "ee497f8400e27cc7197b7799ac3216198b3e2f6a0d999f04fe9688ebacb89866" },
  "FED-W2-048": { final: [684900, 0, 684900, 0], input: "fnv1a-32:fd4f8a16", output: "553934e40dbf971eb2a5f50ff9262bc4e77a5f1f1e0fbf1b42c7f798701323fa" },
  "FED-W2-049": { final: [574900, 0, 574900, 0], input: "fnv1a-32:b5d9dc5c", output: "8d91485de89a23231fdfc26cf4631d2d52ff663a0a8e3b97e2a4cf2dd6aa45fd" },
  "FED-W2-050": { final: [1297206, 0, 1297206, 0], input: "fnv1a-32:33408d93", output: "1179b2ccb541eddad4c29996d738f3a6f21d3a094dbd246876315b8316b901e1" },
  "FED-W2-051": { final: [684900, 0, 684900, 0], input: "fnv1a-32:08144ba9", output: "17c84e95044b530a7c11f96549508fa070c5dc92deba03c608438b3452ebbd91" },
  "FED-W2-052": { final: [618900, 0, 618900, 0], input: "fnv1a-32:657599fe", output: "22f5be3eb594cb08fb616e46df2c9dbaf7bbe609cabbd1e8ec66370ea4096d28" },
  "FED-W2-053": { final: [816900, 0, 816900, 0], input: "fnv1a-32:3c84e691", output: "5e90ac071850d172540fefdcbf69d33f66cff770278f0e6f9af217ffd382da90" },
  "FED-W2-054": { final: [3262700, 0, 3262700, 0], input: "fnv1a-32:636a7884", output: "abd02b70000d426798861afb669ffba19c7cb3010f6d02ae8c82e90cb388d76e" },
  "FED-W2-055": { final: [1014900, 0, 1014900, 0], input: "fnv1a-32:b7c17904", output: "da2c83528c0b203ac9c1eb4ce929df1ca48fe1019eaba2855b45657c14fc4e82" },
  "FED-W2-056": { final: [1625494, 0, 1625494, 0], input: "fnv1a-32:2842a393", output: "75b0b9f09024c7b51e335e9bd22734b33bf81f1d23aee57ecf859f91258c9fbc" },
  "FED-W2-057": { final: [1809800, 0, 1809800, 0], input: "fnv1a-32:4a3d7613", output: "09b29e0ce44d8065147f1409ca8a46aec793a82da8d46470e9a21c63ea3d215c" },
  "FED-W2-058": { final: [1124900, 0, 1124900, 0], input: "fnv1a-32:fadbc106", output: "a2145b25232681de0672d570356cfe1ce43db72aa592cbc0764602437f4e913c" },
  "FED-W2-059": { final: [2386700, 0, 2386700, 0], input: "fnv1a-32:0949e1fc", output: "7076502569df576b5cef5b9e66e1a1ffd22ea9771fa7f67cf9e806498dff9f65" },
  "FED-W2-060": { final: [6993475, 90000, 6903475, 0], input: "fnv1a-32:179ffb07", output: "0de2bbd2f52005041727f4002453ccacaaac421ddc040324675f1909dc2e3567" },
  "W2-BND-INC-000": { final: [0, 0, 0, 0], input: "fnv1a-32:3c7d5097", output: "c927530fa822da22b4687175db0cb8b76d6c04e5fc9f79e43dc2517290739ac3" },
  "W2-BND-INC-001": { final: [0, 0, 0, 0], input: "fnv1a-32:5bef3726", output: "16711f1182789bb881b2dd5956152232915bdc5322bed3e5551d6deea5ced053" },
  "W2-BND-SS-BELOW": { final: [3133076, 0, 3133076, 0], input: "fnv1a-32:0e01e5cd", output: "b80d61cc54fa35037a6ba94833b388dabe718293962b9b6d5c1997bed1ffcc2e" },
  "W2-BND-SS-EXACT": { final: [3133100, 0, 3133100, 0], input: "fnv1a-32:4630d582", output: "8681ed338cfdcdd5c7bc7d6752950769eb8df2014ff95ec6d4ee439646b45a59" },
  "W2-BND-SS-ABOVE": { final: [3133124, 0, 3133124, 0], input: "fnv1a-32:e9768013", output: "63b15e6e535aad3b255106ba08be0e2fd5e556a56cbc1115bdb93cdc4772f9a7" },
  "W2-BND-INC-LARGE": { final: [32839275, 720000, 32119275, 0], input: "fnv1a-32:363d64d2", output: "5ba73d2867a42c879f4a88a60a004c18f113757c47b7a47fe96e227a4d7dd89e" },
  "W2-BND-AM-SINGLE-BELOW": { final: [3706676, 0, 3706676, 0], input: "fnv1a-32:bb49834b", output: "755d59a6ee485e6945c21474b0ebfac93dfc107a3a33645238ca49a9d7e968e3" },
  "W2-BND-AM-SINGLE-EXACT": { final: [3706700, 0, 3706700, 0], input: "fnv1a-32:702e6c4e", output: "9665e105ce270dd6a5d7beb1c2d348e84f02403839e090dc428b17230b5157b0" },
  "W2-BND-AM-SINGLE-ABOVE": { final: [3706725, 1, 3706724, 0], input: "fnv1a-32:acc34dc4", output: "b87fb74393673bdfbefa0b3b776b3f9a114e02d4a6051f56b876ae9cf0f987c4" },
  "W2-BND-AM-MFJ-BELOW": { final: [3813376, 0, 3813376, 0], input: "fnv1a-32:59a7470e", output: "84d78ac19b850d089914f919257ae6c263b901ccf4fa03b864ee64f4ed545720" },
  "W2-BND-AM-MFJ-EXACT": { final: [3813400, 0, 3813400, 0], input: "fnv1a-32:b573044d", output: "efea26664221031fc19b96834b9051e78d367d598f00fd69b742c87bda70e0f4" },
  "W2-BND-AM-MFJ-ABOVE": { final: [3813425, 0, 3813425, 0], input: "fnv1a-32:a932fbff", output: "0c0dc3de14e7b08d17b814bcb64fbeff46ff0405abb25a26755ffb234a4836ed" },
  "W2-BND-AM-MFS-BELOW": { final: [1906676, 0, 1906676, 0], input: "fnv1a-32:70190205", output: "bf7e8141bb145afe07e1b7b904f163575d8a134f9800fff307e1558e4d7a4fdb" },
  "W2-BND-AM-MFS-EXACT": { final: [1906700, 0, 1906700, 0], input: "fnv1a-32:3d72fa70", output: "26d00d7674d5dfd808921865cf63881d1912d81b0651a010d0a6eb357d17b6fa" },
  "W2-BND-AM-MFS-ABOVE": { final: [1906725, 0, 1906725, 0], input: "fnv1a-32:2d9be08c", output: "4c2bce878e4395632525537d0d02c49dd1b813a11717cd219d0abbe4959bb076" },
  "W2-BND-AM-HOH-BELOW": { final: [3343776, 0, 3343776, 0], input: "fnv1a-32:c93b0316", output: "efc60bc4dfe50d0652c4df7b7f20f75ebd0f8644560706793fbab8c2dda46a59" },
  "W2-BND-AM-HOH-EXACT": { final: [3343800, 0, 3343800, 0], input: "fnv1a-32:70b4d8f5", output: "49cc77d5bf00609c941978475437b077d2ce456f1b63f56472385442efd18155" },
  "W2-BND-AM-HOH-ABOVE": { final: [3343825, 1, 3343824, 0], input: "fnv1a-32:93e4badb", output: "42b1c794dc802ee5c2247b893b77b99b4814c48f021e623e4280259f4949751a" },
  "W2-BND-TIP-ZERO": { final: [507150, 0, 507150, 0], input: "fnv1a-32:7c843cd5", output: "c1df50568046f8c74a939378dc70a6d5e80147b8fa4846a4ca1d28bc5e502550" },
  "W2-BND-TIP-ONE": { final: [507150, 0, 507150, 0], input: "fnv1a-32:9ed2149e", output: "3629fb56198db8e1b6842de4fd2b6e49bf045987c4bc0491e8151382e5af0baa" },
  "W2-BND-TIP-CAP": { final: [1906700, 0, 1906700, 0], input: "fnv1a-32:22f68827", output: "1a0ab92d1bd3e41e1b100280c104c14a7fb15b9c495aa774aefa3fb81d2e9cc8" },
  "W2-BND-TIP-PHASEOUT-EXACT": { final: [2266700, 0, 2266700, 0], input: "fnv1a-32:ff4221ec", output: "1f590ac41f9868c8f08272f4f96930b041833c1059ead785c3e62f1452a96f79" },
  "W2-BND-TIP-PHASEOUT-ABOVE": { final: [2533100, 0, 2533100, 0], input: "fnv1a-32:c3abb31f", output: "f9d40edb95a1c028808b8fedd75319abcc78783623b89da20892cad2c35a857b" },
  "W2-BND-TIP-MIXED": { final: [507162, 0, 507162, 0], input: "fnv1a-32:3a0deff5", output: "753c265b14d3c72553d1ac067576f17a9ab4d95e3a1075841de3ca8dd27bb8de" },
  "W2-BND-OT-ZERO": { final: [507150, 0, 507150, 0], input: "fnv1a-32:e58f0a43", output: "c1df50568046f8c74a939378dc70a6d5e80147b8fa4846a4ca1d28bc5e502550" },
  "W2-BND-OT-ORDINARY": { final: [507162, 0, 507162, 0], input: "fnv1a-32:3905655c", output: "99f1fd21e0e216a8386fa58f3791673aeb03c17b5187b6ff80629e1fdab3612e" },
  "W2-BND-OT-MINIMUM": { final: [507162, 0, 507162, 0], input: "fnv1a-32:39035c71", output: "cb2837b5e4954c364e09de6b321b806e7c8007e05105f145a15a9a6d44b2228a" },
  "W2-BND-OT-CAP": { final: [1619900, 0, 1619900, 0], input: "fnv1a-32:2733b835", output: "4b99a98cc37c105e4e35c6f042e390db8ed6ce8bf32490bf009e40d78f4bbc2e" },
  "W2-BND-OT-PARTIAL": { final: [662900, 0, 662900, 0], input: "fnv1a-32:9b766d4d", output: "c848c01eda3771ba555de2fc1256d061f0989e2d7238e8ca3baaf6f296f4152f" },
  "W2-BND-OT-PHASEOUT-EXACT": { final: [2386700, 0, 2386700, 0], input: "fnv1a-32:2cf4ce7e", output: "7076502569df576b5cef5b9e66e1a1ffd22ea9771fa7f67cf9e806498dff9f65" },
  "W2-BND-OT-PHASEOUT-ABOVE": { final: [6993475, 90000, 6903475, 0], input: "fnv1a-32:02da732f", output: "0de2bbd2f52005041727f4002453ccacaaac421ddc040324675f1909dc2e3567" },
  "W2-BND-BEN-FRINGE": { final: [519150, 0, 519150, 0], input: "fnv1a-32:24f719c2", output: "077a197d54f62233876ba4d6b948dbc5224180e785e350a954c24b313cf10108" },
  "W2-BND-BEN-GTL": { final: [519150, 0, 519150, 0], input: "fnv1a-32:ba9140b6", output: "077a197d54f62233876ba4d6b948dbc5224180e785e350a954c24b313cf10108" },
  "W2-BND-BEN-STOCK": { final: [684900, 0, 684900, 0], input: "fnv1a-32:30da51ae", output: "553934e40dbf971eb2a5f50ff9262bc4e77a5f1f1e0fbf1b42c7f798701323fa" },
  "W2-BND-BEN-SEVERANCE": { final: [684900, 0, 684900, 0], input: "fnv1a-32:51a119f9", output: "553934e40dbf971eb2a5f50ff9262bc4e77a5f1f1e0fbf1b42c7f798701323fa" },
  "W2-BND-BEN-EXCLUSIONS": { final: [1388900, 0, 1388900, 0], input: "fnv1a-32:90758598", output: "86bb4dd19a8882c1589c18da53f21411a01f194e7c7b640b6ec2f5092aa9710f" },
  "W2-X-001": { final: [1961606, 0, 1961606, 0], input: "fnv1a-32:396e8b6b", output: "836edec8d59cb5602ef14c9139552f58bf04d17aae9e9ec0b050a56b22d386f6" },
  "W2-X-002": { final: [5200300, 18000, 5182300, 0], input: "fnv1a-32:5bea376f", output: "5930ed7763551f3d8ab7dd9ffd3f541d64852e2742f76c06c887e85b37bc2f23" },
  "W2-X-003": { final: [15644725, 315000, 15329725, 0], input: "fnv1a-32:fc683fd8", output: "c2bbf82f325d6130c9d7e89651740f5e106e316518a9fc88a4017f661b7a225c" },
  "W2-X-004": { final: [1338300, 0, 1338300, 0], input: "fnv1a-32:77a0cec2", output: "429ea6efe02aab5b90f6d272b980be8af594806a34ccf08fe9071b3519a01e60" },
  "W2-X-005": { final: [1388900, 0, 1388900, 0], input: "fnv1a-32:85c00ab8", output: "86bb4dd19a8882c1589c18da53f21411a01f194e7c7b640b6ec2f5092aa9710f" },
  "W2-X-006": { final: [5247300, 458180, 4789120, 0], input: "fnv1a-32:38fae08f", output: "5f827f52c59adab041078d5712c5dc01567ae2e18894cbd0a263018c4c46d36e" },
  "W2-X-007": { final: [7243400, 458180, 6785220, 0], input: "fnv1a-32:4b7707df", output: "ee286638431a893d88e9f12e9959fd96f88258bccb375475222f554ef0448ec8" },
  "W2-X-008": { final: [56519, 432800, 0, 376281], input: "fnv1a-32:a892f386", output: "736c02433912306f6afb2af29340e2b7189554f39d7a10ba0f3a5e3af3cee85e" },
});

const REQUIRED_AUTHORITY_IDS = FEDERAL_W2_2025_AUTHORITIES.map((authority) => authority.id);

function expected(lock: FederalW2GoldenLock): TaxScenarioExpectedResults {
  const [returnTaxCents, totalPaymentsCents, balanceDueCents, refundCents] = lock.final;
  return {
    outputs: {
      returnTaxCents: { amountCents: returnTaxCents, rounding: 'cents' },
      totalPaymentsCents: { amountCents: totalPaymentsCents, rounding: 'cents' },
      balanceDueCents: { amountCents: balanceDueCents, rounding: 'cents' },
      refundCents: { amountCents: refundCents, rounding: 'cents' },
    },
    intermediates: {},
    requiredRuleIds: [...FEDERAL_W2_2025_RULE_IDS],
    requiredAuthorityIds: REQUIRED_AUTHORITY_IDS,
    minimumRulesEvaluated: FEDERAL_W2_2025_RULE_IDS.length,
  };
}

function taxpayer(input: FederalW2AccuracyInput): TaxScenario['taxpayer'] {
  return {
    filingStatus: input.filingStatus,
    age: input.primaryAge65OrOlder ? 65 : 35,
    isBlind: Boolean(input.primaryIsBlind),
    isUSResident: true,
    canBeClaimedAsDependent: false,
  };
}

function scenarioForDraft(draft: (typeof FEDERAL_W2_PHASE2_SCENARIO_DRAFTS)[number]): TaxScenario<FederalW2AccuracyInput> {
  const lock = FEDERAL_W2_PHASE2_GOLDEN_LOCKS[draft.id];
  if (!lock) {
    throw new Error(`No checked-in Phase 2 golden lock exists for ${draft.id}.`);
  }
  return deepFreeze({
    id: draft.id,
    schemaVersion: '1.0' as const,
    revision: 1,
    title: draft.title,
    status: 'required' as const,
    taxYear: draft.input.taxYear,
    jurisdiction: { country: 'US' },
    taxpayer: taxpayer(draft.input),
    input: draft.input,
    expected: expected(lock),
    authorityIds: REQUIRED_AUTHORITY_IDS,
    classification: {
      layer: draft.layer,
      scenarioClass: draft.scenarioClass,
      domain: 'federal-w2-compensation-and-payroll-tax',
      tags: draft.tags,
    },
    boundary: draft.boundary,
    engineId: FEDERAL_W2_ACCURACY_ENGINE_ID,
    fixtureFingerprint: lock.input,
  });
}

export const FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS: readonly TaxScenario<FederalW2AccuracyInput>[] = deepFreeze(
  FEDERAL_W2_PHASE2_SCENARIO_DRAFTS.map(scenarioForDraft),
);

/** Structural validation intentionally does not recompute expected outputs. */
export function validateFederalW2Phase2GoldenScenarios(): readonly string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  const draftIds = new Set(FEDERAL_W2_PHASE2_SCENARIO_DRAFTS.map((draft) => draft.id));

  if (FEDERAL_W2_PHASE2_BASE_SCENARIO_COUNT !== 60) {
    errors.push(`Expected 60 base W-2 scenarios but found ${FEDERAL_W2_PHASE2_BASE_SCENARIO_COUNT}.`);
  }
  if (FEDERAL_W2_PHASE2_BOUNDARY_SCENARIO_COUNT === 0) {
    errors.push('Phase 2 requires generated boundary scenarios.');
  }
  if (FEDERAL_W2_PHASE2_CROSS_ENGINE_SCENARIO_COUNT !== 8) {
    errors.push(`Expected 8 W-2 cross-engine scenarios but found ${FEDERAL_W2_PHASE2_CROSS_ENGINE_SCENARIO_COUNT}.`);
  }

  for (const scenario of FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS) {
    if (seen.has(scenario.id)) errors.push(`Duplicate Phase 2 W-2 scenario ${scenario.id}.`);
    seen.add(scenario.id);
    const lock = FEDERAL_W2_PHASE2_GOLDEN_LOCKS[scenario.id];
    if (!lock) {
      errors.push(`${scenario.id} has no checked-in golden lock.`);
      continue;
    }
    if (scenario.fixtureFingerprint !== lock.input) {
      errors.push(`${scenario.id} fixture fingerprint does not match its checked-in lock.`);
    }
    if (createDeterministicFingerprint(scenario.input) !== lock.input) {
      errors.push(`${scenario.id} input facts changed without an intentional fixture fingerprint update.`);
    }
    if (!/^[a-f0-9]{64}$/i.test(lock.output)) {
      errors.push(`${scenario.id} has an invalid SHA-256 output golden.`);
    }
    if (lock.final.length !== 4 || lock.final.some((amount) => !Number.isSafeInteger(amount) || amount < 0)) {
      errors.push(`${scenario.id} has an invalid final-outcome golden.`);
    }
  }

  for (const id of Object.keys(FEDERAL_W2_PHASE2_GOLDEN_LOCKS)) {
    if (!draftIds.has(id)) errors.push(`Golden lock ${id} has no corresponding scenario input.`);
  }
  return errors;
}

export function runFederalW2Phase2GoldenSuite(): TaxAccuracySuiteResult {
  return runTaxAccuracySuite(FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS, [federalW2AccuracyScenarioEngine]);
}
