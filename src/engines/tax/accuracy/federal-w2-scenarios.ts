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
  readonly final?: FinalOutcomeGolden;
  readonly input: string;
  readonly output?: string;
  readonly reviewOnlyReason?: string;
}

export const FEDERAL_W2_PHASE2_GOLDEN_LOCKS: Readonly<Record<string, FederalW2GoldenLock>> = deepFreeze({
  "FED-W2-001": { final: [795500, 900000, 0, 104500], input: "fnv1a-32:f5a93a76", output: "fc92263ac55a8f423e920e2e75407c618a012f01b232c0183452f5c26c568a7b" },
  "FED-W2-002": { final: [795500, 900000, 0, 104500], input: "fnv1a-32:e938f311", output: "fc92263ac55a8f423e920e2e75407c618a012f01b232c0183452f5c26c568a7b" },
  "FED-W2-003": { final: [1125500, 0, 1125500, 0], input: "fnv1a-32:1038d01a", output: "37c156818f56e091a5373be2dc3de30d6151e4e8875117340a95ca2741444899" },
  "FED-W2-004": { final: [774600, 1000000, 0, 225400], input: "fnv1a-32:226e6b6d", output: "2254316dbe2dc0252210728932f25f61ca2ebd65a5ba23a80cc35c72bab8ea4a" },
  "FED-W2-005": { final: [2139800, 0, 2139800, 0], input: "fnv1a-32:6d1dee33", output: "b55130c00c11f0cb52d44e7fcef68ed22fbb608877e96c449541e6e6a7837c09" },
  "FED-W2-006": { final: [522500, 0, 522500, 0], input: "fnv1a-32:82f8d3db", output: "8c7b162df7ebbf9d1f1e525153e44d0e8d49bde07871d3cf4dc6c90d0b5956db" },
  "FED-W2-007": { final: [685500, 0, 685500, 0], input: "fnv1a-32:1c09aa17", output: "183cf7afba0a4fb768fd6d5f7e54444baf5655c202f6ea3200e2719740376a51" },
  "FED-W2-008": { final: [387500, 0, 387500, 0], input: "fnv1a-32:74091317", output: "ceef1daf7e25f7cf6f4066ca93e1b853fd2b48ce863de48dc15704853584d932" },
  "FED-W2-009": { final: [387500, 1000000, 0, 612500], input: "fnv1a-32:bc15bc19", output: "bd84f257f186cf5cb1b7f06dd93b9d86a0bfc0451710b36e1539e399d2c42267" },
  "FED-W2-010": { final: [387500, 100000, 287500, 0], input: "fnv1a-32:a7b08e8f", output: "71c9099e891087d9fc033d3b6518690da0611c25b2418827654a12abfdf6f5d3" },
  "FED-W2-011": { final: [3706700, 148180, 3558520, 0], input: "fnv1a-32:b5d24230", output: "528b665f0cc12b0343c337a9592c490d94bbb2151b5907ee90a1a01f4e08216e" },
  "FED-W2-012": { final: [3226700, 24180, 3202520, 0], input: "fnv1a-32:b507d8ac", output: "6157fd43bd65aad06549b5799247708e292de438fe2068aa5c35c2f9104eb05a" },
  "FED-W2-013": { final: [3106700, 0, 3106700, 0], input: "fnv1a-32:5ddf8ce6", output: "4135d7fdc0ceee2908a3f4cc8b32e78a0c03b41f326908deb628680ce6a168f5" },
  "FED-W2-014": { final: [5247300, 458180, 4789120, 0], input: "fnv1a-32:3d9dbce6", output: "5f827f52c59adab041078d5712c5dc01567ae2e18894cbd0a263018c4c46d36e" },
  "FED-W2-015": { final: [4311400, 36000, 4275400, 0], input: "fnv1a-32:431ce30d", output: "cda10141506e6b22eb820087224496a167127be4af4f0e6adc570d39a8a30dd6" },
  "FED-W2-016": { final: [4311400, 0, 4311400, 0], input: "fnv1a-32:d3f3d919", output: "f39055eaf2fd1ee4209e3631b55a1862d2c33cabea8bc195ec565709e10db5e9" },
  "FED-W2-017": { final: [1786700, 0, 1786700, 0], input: "fnv1a-32:cb86b22a", output: "580354e6f7ba6ac467d83b418243075c07cf65c3a0da4c3b38b3e4a2761cdd11" },
  "FED-W2-018": { final: [1961391, 0, 1961391, 0], input: "fnv1a-32:b1110d43", output: "a689987d5fc93f54af2e38e3c4585ee79755577d6b7bf52156f573ecf5a20a61" },
  "FED-W2-019": { final: [2112483, 0, 2112483, 0], input: "fnv1a-32:9f98afe6", output: "0845118eb292d7fba330d066b41e3212b45a96aa4670c14c6b54bb92ad30b152" },
  "FED-W2-020": { final: [1715500, 0, 1715500, 0], input: "fnv1a-32:e5c6bbf0", output: "9c3fc8b78047b6530e34c4a0ddd7492b7d71fd322d66b379888ef822c3019f73" },
  "FED-W2-021": { final: [3133076, 0, 3133076, 0], input: "fnv1a-32:8ef380f2", output: "b80d61cc54fa35037a6ba94833b388dabe718293962b9b6d5c1997bed1ffcc2e" },
  "FED-W2-022": { final: [3133100, 0, 3133100, 0], input: "fnv1a-32:aeb9e83a", output: "8681ed338cfdcdd5c7bc7d6752950769eb8df2014ff95ec6d4ee439646b45a59" },
  "FED-W2-023": { final: [3133124, 0, 3133124, 0], input: "fnv1a-32:0a8c06ea", output: "63b15e6e535aad3b255106ba08be0e2fd5e556a56cbc1115bdb93cdc4772f9a7" },
  "FED-W2-024": { final: [3226700, 24180, 3202520, 0], input: "fnv1a-32:dfd1af52", output: "6157fd43bd65aad06549b5799247708e292de438fe2068aa5c35c2f9104eb05a" },
  "FED-W2-025": { final: [3706676, 0, 3706676, 0], input: "fnv1a-32:c036e829", output: "755d59a6ee485e6945c21474b0ebfac93dfc107a3a33645238ca49a9d7e968e3" },
  "FED-W2-026": { final: [3706700, 0, 3706700, 0], input: "fnv1a-32:d1ddf9b3", output: "9665e105ce270dd6a5d7beb1c2d348e84f02403839e090dc428b17230b5157b0" },
  "FED-W2-027": { final: [3706725, 1, 3706724, 0], input: "fnv1a-32:bc65b174", output: "b87fb74393673bdfbefa0b3b776b3f9a114e02d4a6051f56b876ae9cf0f987c4" },
  "FED-W2-028": { final: [6993475, 90000, 6903475, 0], input: "fnv1a-32:91cb9ea0", output: "80568001bb30af1ad936c0999b06cc89bd2ee0c0f1f78908d390dd94ce22dd81" },
  "FED-W2-029": { final: [6544025, 90000, 6454025, 0], input: "fnv1a-32:3c366ecd", output: "ef4ecc6bbb8b47cf7647d84a9c88f7c49ebe758ee6cc2ec726acad26592046fe" },
  "FED-W2-030": { final: [5058400, 0, 5058400, 0], input: "fnv1a-32:8539d216", output: "6eadfcee58e332e4ad50ee8b409387066a5c54945a0507cd0b41efced1ecf46f" },
  "FED-W2-031": { final: [905500, 1100000, 0, 194500], input: "fnv1a-32:fd94414f", output: "a78b8f46294bcae689390b0f655c5cffae931869fc18b81ec81d62ac456c9eae" },
  "FED-W2-032": { final: [905500, 1100000, 0, 194500], input: "fnv1a-32:4f9bc2a4", output: "a78b8f46294bcae689390b0f655c5cffae931869fc18b81ec81d62ac456c9eae" },
  "FED-W2-033": { final: [1125500, 0, 1125500, 0], input: "fnv1a-32:ff0ef4b9", output: "37c156818f56e091a5373be2dc3de30d6151e4e8875117340a95ca2741444899" },
  "FED-W2-034": { final: [1125500, 0, 1125500, 0], input: "fnv1a-32:8743b0e2", output: "37c156818f56e091a5373be2dc3de30d6151e4e8875117340a95ca2741444899" },
  "FED-W2-035": { final: [559000, 0, 559000, 0], input: "fnv1a-32:d74c18bc", output: "a98ce87faff3b4063f00235806ad3d062d3b813ef689aed344b684d4a18b695d" },
  "FED-W2-036": { final: [3466700, 0, 3466700, 0], input: "fnv1a-32:f1d00d56", output: "de4cd3f028892f82cdb0110abd59aa34d00de4cbea7375191ab569e50264e73b" },
  "FED-W2-037": { final: [3955700, 9000, 3946700, 0], input: "fnv1a-32:dcc0629c", output: "60bf1c2d001f1680a63ade0a5d99502cc32a59f0c33a17ab2a7ddea489096a66" },
  "FED-W2-038": { final: [2193780, 0, 2193780, 0], input: "fnv1a-32:bff6a63c", output: "5911c12cd9827a869a21e8e0473fa6cb2deadd602b60c9200abe7ab684d39c84" },
  "FED-W2-039": { final: [905500, 220000, 685500, 0], input: "fnv1a-32:8f0b6a7f", output: "c819969ad8f2edae7e56201c96fa5ef67aa0046ecd6838cb7d8a0821fed61a44" },
  "FED-W2-040": { final: [1015500, 330000, 685500, 0], input: "fnv1a-32:8d105793", output: "3fd6c5391e385f3fae04a60e05040da34ab50bca6aba7486a75ac126be72c228" },
  "FED-W2-041": { final: [507500, 0, 507500, 0], input: "fnv1a-32:97de7945", output: "3f946c1cba3c36853a9890740d11d6ead6b63f796e4aa51143c08c132a105094" },
  "FED-W2-042": { final: [507500, 0, 507500, 0], input: "fnv1a-32:30412f98", output: "3f946c1cba3c36853a9890740d11d6ead6b63f796e4aa51143c08c132a105094" },
  "FED-W2-043": { final: [507500, 0, 507500, 0], input: "fnv1a-32:27309efb", output: "3f946c1cba3c36853a9890740d11d6ead6b63f796e4aa51143c08c132a105094" },
  "FED-W2-044": { final: [2986700, 0, 2986700, 0], input: "fnv1a-32:d1c63128", output: "c58f7fc762a73733f329479acf4afc2ab480c5793d83bc99b140b966b9d59344" },
  "FED-W2-045": { final: [3226700, 0, 3226700, 0], input: "fnv1a-32:4b863728", output: "e50f4c7f65f2d3aaaddde191b5d8d86410eee06640502899ef775de4e7cea3d1" },
  "FED-W2-046": { final: [3831200, 4500, 3826700, 0], input: "fnv1a-32:76b2fec3", output: "86df5b0b0b00e0c6d5a68b5005c2b44765573edc827d2038cb0a653739f7fd2f" },
  "FED-W2-047": { final: [507500, 0, 507500, 0], input: "fnv1a-32:c6b7534b", output: "7f1db2179ae097fa5ac452fc0f0a21c96d3d4ebdd912d62e676f6d9da86b8c92" },
  "FED-W2-048": { final: [685500, 0, 685500, 0], input: "fnv1a-32:8bc951f5", output: "183cf7afba0a4fb768fd6d5f7e54444baf5655c202f6ea3200e2719740376a51" },
  "FED-W2-049": { final: [575500, 0, 575500, 0], input: "fnv1a-32:1126506d", output: "68084bba67ac24156862e8cbe5eb5eaed22a26f345347659dc2477953ccd73a6" },
  "FED-W2-050": { final: [1296991, 0, 1296991, 0], input: "fnv1a-32:6dfd83aa", output: "5fda630b41fbd26c23a6c32da07db362e446f8252a2ac9867c45e72011347ce9" },
  "FED-W2-051": { final: [685500, 0, 685500, 0], input: "fnv1a-32:cd77b68c", output: "469797899840c3e1dfe14824dab7516aaa00d892dc478b7f028a1a4cb063e450" },
  "FED-W2-052": { final: [619500, 0, 619500, 0], input: "fnv1a-32:18085a37", output: "0a6d31a8003166a19989ab39fa61d126ee6014e825772aa97920c5aa465ec3bd" },
  "FED-W2-053": { final: [817500, 0, 817500, 0], input: "fnv1a-32:73ff6020", output: "3d577a4322e81eb416afb2816f47a4a5e4462d87e1971d23f1afc55aedd12b48" },
  "FED-W2-054": { final: [3262700, 0, 3262700, 0], input: "fnv1a-32:b4b9d2d5", output: "abd02b70000d426798861afb669ffba19c7cb3010f6d02ae8c82e90cb388d76e" },
  "FED-W2-055": { final: [1015500, 0, 1015500, 0], input: "fnv1a-32:abffbd3b", output: "1acd70b8bd40a6da5efa9c1e7a239253544e5aeaa222c1b152f12efb57142824" },
  "FED-W2-056": { final: [1625100, 0, 1625100, 0], input: "fnv1a-32:ee7ec598", output: "42b5d44aeef79255253d5f6a72243700ab1405416bb92bb2dd12f4533200cb80" },
  "FED-W2-057": { final: [1809800, 0, 1809800, 0], input: "fnv1a-32:4ac39230", output: "09b29e0ce44d8065147f1409ca8a46aec793a82da8d46470e9a21c63ea3d215c" },
  "FED-W2-058": { final: [1125500, 0, 1125500, 0], input: "fnv1a-32:e1ae1d5f", output: "f03a7b223ab19bbd26f70d49ac74fa9ed9624fb2a80a4530cddca6a893e7df46" },
  "FED-W2-059": { final: [2386700, 0, 2386700, 0], input: "fnv1a-32:0dcce3e9", output: "7076502569df576b5cef5b9e66e1a1ffd22ea9771fa7f67cf9e806498dff9f65" },
  "FED-W2-060": { final: [6993475, 90000, 6903475, 0], input: "fnv1a-32:56a2bdca", output: "0de2bbd2f52005041727f4002453ccacaaac421ddc040324675f1909dc2e3567" },
  "W2-BND-INC-000": { final: [0, 0, 0, 0], input: "fnv1a-32:51bc479a", output: "c927530fa822da22b4687175db0cb8b76d6c04e5fc9f79e43dc2517290739ac3" },
  "W2-BND-INC-001": { final: [0, 0, 0, 0], input: "fnv1a-32:e4b63dff", output: "16711f1182789bb881b2dd5956152232915bdc5322bed3e5551d6deea5ced053" },
  "W2-BND-SS-BELOW": { final: [3133076, 0, 3133076, 0], input: "fnv1a-32:33d37176", output: "b80d61cc54fa35037a6ba94833b388dabe718293962b9b6d5c1997bed1ffcc2e" },
  "W2-BND-SS-EXACT": { final: [3133100, 0, 3133100, 0], input: "fnv1a-32:1eecd9b9", output: "8681ed338cfdcdd5c7bc7d6752950769eb8df2014ff95ec6d4ee439646b45a59" },
  "W2-BND-SS-ABOVE": { final: [3133124, 0, 3133124, 0], input: "fnv1a-32:4d4381d8", output: "63b15e6e535aad3b255106ba08be0e2fd5e556a56cbc1115bdb93cdc4772f9a7" },
  "W2-BND-INC-LARGE": { final: [32839275, 720000, 32119275, 0], input: "fnv1a-32:96d68fc9", output: "5ba73d2867a42c879f4a88a60a004c18f113757c47b7a47fe96e227a4d7dd89e" },
  "W2-BND-AM-SINGLE-BELOW": { final: [3706676, 0, 3706676, 0], input: "fnv1a-32:f376ea34", output: "755d59a6ee485e6945c21474b0ebfac93dfc107a3a33645238ca49a9d7e968e3" },
  "W2-BND-AM-SINGLE-EXACT": { final: [3706700, 0, 3706700, 0], input: "fnv1a-32:928a823d", output: "9665e105ce270dd6a5d7beb1c2d348e84f02403839e090dc428b17230b5157b0" },
  "W2-BND-AM-SINGLE-ABOVE": { final: [3706725, 1, 3706724, 0], input: "fnv1a-32:3f958cf7", output: "b87fb74393673bdfbefa0b3b776b3f9a114e02d4a6051f56b876ae9cf0f987c4" },
  "W2-BND-AM-MFJ-BELOW": { final: [3813376, 0, 3813376, 0], input: "fnv1a-32:63d4bda9", output: "84d78ac19b850d089914f919257ae6c263b901ccf4fa03b864ee64f4ed545720" },
  "W2-BND-AM-MFJ-EXACT": { final: [3813400, 0, 3813400, 0], input: "fnv1a-32:fbd87346", output: "efea26664221031fc19b96834b9051e78d367d598f00fd69b742c87bda70e0f4" },
  "W2-BND-AM-MFJ-ABOVE": { final: [3813425, 0, 3813425, 0], input: "fnv1a-32:0fcced44", output: "0c0dc3de14e7b08d17b814bcb64fbeff46ff0405abb25a26755ffb234a4836ed" },
  "W2-BND-AM-MFS-BELOW": { final: [1906676, 0, 1906676, 0], input: "fnv1a-32:29e3363a", output: "bf7e8141bb145afe07e1b7b904f163575d8a134f9800fff307e1558e4d7a4fdb" },
  "W2-BND-AM-MFS-EXACT": { final: [1906700, 0, 1906700, 0], input: "fnv1a-32:7bbec347", output: "26d00d7674d5dfd808921865cf63881d1912d81b0651a010d0a6eb357d17b6fa" },
  "W2-BND-AM-MFS-ABOVE": { final: [1906725, 0, 1906725, 0], input: "fnv1a-32:d8f98c97", output: "4c2bce878e4395632525537d0d02c49dd1b813a11717cd219d0abbe4959bb076" },
  "W2-BND-AM-HOH-BELOW": { final: [3343776, 0, 3343776, 0], input: "fnv1a-32:bfde2dbb", output: "efc60bc4dfe50d0652c4df7b7f20f75ebd0f8644560706793fbab8c2dda46a59" },
  "W2-BND-AM-HOH-EXACT": { final: [3343800, 0, 3343800, 0], input: "fnv1a-32:2395ab18", output: "49cc77d5bf00609c941978475437b077d2ce456f1b63f56472385442efd18155" },
  "W2-BND-AM-HOH-ABOVE": { final: [3343825, 1, 3343824, 0], input: "fnv1a-32:57ca975a", output: "42b1c794dc802ee5c2247b893b77b99b4814c48f021e623e4280259f4949751a" },
  "W2-BND-TIP-ZERO": { final: [507500, 0, 507500, 0], input: "fnv1a-32:4406124e", output: "3f946c1cba3c36853a9890740d11d6ead6b63f796e4aa51143c08c132a105094" },
  "W2-BND-TIP-ONE": { final: [507500, 0, 507500, 0], input: "fnv1a-32:31a32ef1", output: "8bd17c3ce49f6e92e1774d52216ea8ad66984f4c4e5f7e2d76acb4a6349ba4bb" },
  "W2-BND-TIP-CAP": { final: [1906700, 0, 1906700, 0], input: "fnv1a-32:0bc9a8fa", output: "1a0ab92d1bd3e41e1b100280c104c14a7fb15b9c495aa774aefa3fb81d2e9cc8" },
  "W2-BND-TIP-PHASEOUT-EXACT": { final: [2266700, 0, 2266700, 0], input: "fnv1a-32:29fc3e9b", output: "1f590ac41f9868c8f08272f4f96930b041833c1059ead785c3e62f1452a96f79" },
  "W2-BND-TIP-PHASEOUT-ABOVE": { final: [2533100, 0, 2533100, 0], input: "fnv1a-32:1ea2fba8", output: "f9d40edb95a1c028808b8fedd75319abcc78783623b89da20892cad2c35a857b" },
  "W2-BND-TIP-MIXED": { final: [507500, 0, 507500, 0], input: "fnv1a-32:9e979cd6", output: "dd4de5717514f66755c68dc1c2afd4d700a2a05908ca4504ea6fd425b7bfbf43" },
  "W2-BND-OT-ZERO": { final: [507500, 0, 507500, 0], input: "fnv1a-32:f608c5b6", output: "3f946c1cba3c36853a9890740d11d6ead6b63f796e4aa51143c08c132a105094" },
  "W2-BND-OT-ORDINARY": { final: [507500, 0, 507500, 0], input: "fnv1a-32:2e00ef77", output: "5b117e3beb69d29c8086820780ac1c8ece9a746652120a226a9f806b3935fdcd" },
  "W2-BND-OT-MINIMUM": { final: [507500, 0, 507500, 0], input: "fnv1a-32:355a6a7a", output: "063621dd5d91da075d2aaab385888b14a2c991bb05250f5722a554674625be50" },
  "W2-BND-OT-CAP": { final: [1620500, 0, 1620500, 0], input: "fnv1a-32:611524d0", output: "2046ae188d17c47265d7a6a48112ea14659a5dd3a3ff8619920e563d256e825a" },
  "W2-BND-OT-PARTIAL": { final: [663500, 0, 663500, 0], input: "fnv1a-32:ba8ab446", output: "7a492ec1972567d50c91fea6ee605a4055dc837d80083ead46b3b0e23f101c4b" },
  "W2-BND-OT-PHASEOUT-EXACT": { final: [2386700, 0, 2386700, 0], input: "fnv1a-32:ffd15fa7", output: "7076502569df576b5cef5b9e66e1a1ffd22ea9771fa7f67cf9e806498dff9f65" },
  "W2-BND-OT-PHASEOUT-ABOVE": { final: [6993475, 90000, 6903475, 0], input: "fnv1a-32:608b7922", output: "0de2bbd2f52005041727f4002453ccacaaac421ddc040324675f1909dc2e3567" },
  "W2-BND-BEN-FRINGE": { final: [519500, 0, 519500, 0], input: "fnv1a-32:7c933ee3", output: "ccc8cc46da6703c7bd49dfe3b46fa46c9371a7d5abb41daec06c93f579e4c460" },
  "W2-BND-BEN-GTL": { final: [519500, 0, 519500, 0], input: "fnv1a-32:af034283", output: "ccc8cc46da6703c7bd49dfe3b46fa46c9371a7d5abb41daec06c93f579e4c460" },
  "W2-BND-BEN-STOCK": { final: [685500, 0, 685500, 0], input: "fnv1a-32:ed062b85", output: "183cf7afba0a4fb768fd6d5f7e54444baf5655c202f6ea3200e2719740376a51" },
  "W2-BND-BEN-SEVERANCE": { final: [685500, 0, 685500, 0], input: "fnv1a-32:9481ef3c", output: "183cf7afba0a4fb768fd6d5f7e54444baf5655c202f6ea3200e2719740376a51" },
  "W2-BND-BEN-EXCLUSIONS": { final: [1389500, 0, 1389500, 0], input: "fnv1a-32:0a3c572b", output: "77634552dd19ab537fbd9661e2d0eddd2a71645b40261cd3e957c51a17456d76" },
  "W2-X-001": { final: [1961391, 0, 1961391, 0], input: "fnv1a-32:0c457e38", output: "a689987d5fc93f54af2e38e3c4585ee79755577d6b7bf52156f573ecf5a20a61" },
  "W2-X-002": { final: [5200300, 18000, 5182300, 0], input: "fnv1a-32:d438de9c", output: "5930ed7763551f3d8ab7dd9ffd3f541d64852e2742f76c06c887e85b37bc2f23" },
  "W2-X-003": { final: [15644725, 315000, 15329725, 0], input: "fnv1a-32:6aebf741", output: "c2bbf82f325d6130c9d7e89651740f5e106e316518a9fc88a4017f661b7a225c" },
  "W2-X-004": { final: [1338900, 0, 1338900, 0], input: "fnv1a-32:3687d309", output: "53d87e7a0a8b981068457854931bdd96a9513a388fe1d56326a710a011a3f849" },
  "W2-X-005": { final: [1389500, 0, 1389500, 0], input: "fnv1a-32:21f71c1d", output: "77634552dd19ab537fbd9661e2d0eddd2a71645b40261cd3e957c51a17456d76" },
  "W2-X-006": { final: [5247300, 458180, 4789120, 0], input: "fnv1a-32:f0c4957a", output: "5f827f52c59adab041078d5712c5dc01567ae2e18894cbd0a263018c4c46d36e" },
  "W2-X-007": { final: [7243400, 458180, 6785220, 0], input: "fnv1a-32:7292b71a", output: "ee286638431a893d88e9f12e9959fd96f88258bccb375475222f554ef0448ec8" },
  "W2-X-008": { final: [56519, 432800, 0, 376281], input: "fnv1a-32:c6fff349", output: "ff9dcd053d3d3742f02b47e2bb2dd59c54763a54a5e2119c7bba63010d5be285" },
});

const REQUIRED_AUTHORITY_IDS = FEDERAL_W2_2025_AUTHORITIES.map((authority) => authority.id);

function expected(lock: FederalW2GoldenLock): TaxScenarioExpectedResults {
  if (lock.final === undefined) {
    return {
      outputs: {},
      intermediates: {},
      requiredRuleIds: [],
      requiredAuthorityIds: [],
      minimumRulesEvaluated: 0,
    };
  }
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
    status: lock.reviewOnlyReason === undefined ? 'required' as const : 'draft' as const,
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
    const inputFingerprint = createDeterministicFingerprint(scenario.input);
    if (inputFingerprint !== lock.input) {
      errors.push(`${scenario.id} input fingerprint is ${inputFingerprint}; its checked-in lock is ${lock.input}.`);
    }
    if (lock.reviewOnlyReason !== undefined) {
      if (scenario.status !== 'draft' || lock.final !== undefined || lock.output !== undefined) {
        errors.push(`${scenario.id} review-only fixture must be draft-only and must not contain guessed tax outputs.`);
      }
      continue;
    }
    if (lock.output === undefined || !/^[a-f0-9]{64}$/i.test(lock.output)) {
      errors.push(`${scenario.id} has an invalid SHA-256 output golden.`);
    }
    if (lock.final === undefined || lock.final.length !== 4 || lock.final.some((amount) => !Number.isSafeInteger(amount) || amount < 0)) {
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
