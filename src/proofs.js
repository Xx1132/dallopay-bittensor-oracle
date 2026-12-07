// Written by scripts/prepare-proofs.mjs (records) and scripts/attach-proofs.mjs
// (transaction hashes). Each entry keeps the exact evaluation record whose
// SHA-256 is in the transaction memo, so anyone can re-hash it
// (test/interfaces.test.mjs does).
export const PROOFS = {
  "settle": {
    "kind": "SETTLE",
    "invoiceId": "INV-2026-1207",
    "memo": "DPBT1|SETTLE|INV-2026-1207|3a65d8625c3952bed36dc23029ffff101089e4ff38ae64682fa70bd898a8a076",
    "memoHex": "0x44504254317c534554544c457c494e562d323032362d313230377c33613635643836323563333935326265643336646332333032396666666631303130383965346666333861653634363832666137306264383938613861303736",
    "digest": "3a65d8625c3952bed36dc23029ffff101089e4ff38ae64682fa70bd898a8a076",
    "to": "0x95f30972730889Cf0F878530b0c3F6E5a5145158",
    "valueWei": "1000000000000",
    "decidedAt": "2026-12-07T17:45:27.749Z",
    "liveSubnets": 0,
    "txHash": "0xa4ca0bb226aaa199c5b18b80d758ae70b3e258b100c8a248cc728a08f3ea575a",
    "baseSepoliaBlock": 68722773,
    "from": "0xb42f812a44c22cc6b861478900401ee759ebead6",
    "record": {
      "v": "DPBT1",
      "policy": "dpbt-policy-1",
      "invoice_id": "INV-2026-1207",
      "invoice_sha256": "302adc6b24d6a15608331122a0b331152b68f1f4ee4dba64204e59d1ff0b1c1b",
      "settlement": {
        "chain": "base-sepolia",
        "token": "0xeabe91b8f305f4ebf01565d0c09350eaecb6df8a",
        "to": "0x95f30972730889cf0f878530b0c3f6e5a5145158",
        "amount": "125.00"
      },
      "anchor": {
        "chain": "bittensor-finney",
        "block": 9671774,
        "hash": "0xe666b649c0311c6506370d5b7124d0e66480b3b5c71e472dc12977263c206543"
      },
      "require_live": false,
      "stages": [
        {
          "key": "sn64",
          "netuid": 64,
          "mode": "FALLBACK",
          "score": 100,
          "flags": [],
          "evidence_sha256": "5a56eeaa2e4a89ca32b9c376b2dc4927ae19fb58aeea37d41fdde22660c8def9",
          "chain_registered": true
        },
        {
          "key": "sn22",
          "netuid": 22,
          "mode": "FALLBACK",
          "score": 100,
          "flags": [],
          "evidence_sha256": "f2b68245253f3d86a4697afca90dc6823c0e016a2c70710950002e9f7de51310",
          "chain_registered": true
        },
        {
          "key": "sn62",
          "netuid": 62,
          "mode": "FALLBACK",
          "score": 100,
          "flags": [],
          "evidence_sha256": "34bdce0f7157d2de2d12c7e66377599863227df34eb30868755ed57a3a6d3380",
          "chain_registered": true
        },
        {
          "key": "sn8",
          "netuid": 8,
          "mode": "FALLBACK",
          "score": 100,
          "flags": [],
          "evidence_sha256": "844bd7aea9f271182d4bef1396589fdb1fabf1301e2d6de45a8f856764ceed5f",
          "chain_registered": true
        },
        {
          "key": "sn34",
          "netuid": 34,
          "mode": "FALLBACK",
          "score": 100,
          "flags": [],
          "evidence_sha256": "d59cbb3a2325dc5b860a0bb486b20c6e7f696ffad97f84ddb06d859fc61dc223",
          "chain_registered": true
        }
      ],
      "weights": {
        "sn64": 0.3,
        "sn22": 0.2,
        "sn62": 0.2,
        "sn8": 0.15,
        "sn34": 0.15
      },
      "score": 100,
      "min_score": 70,
      "decision": "APPROVED",
      "reasons": []
    },
    "execution": "smart-account",
    "txTo": "0xdb9b1e94b5b69df7e401ddbede43491141047db3"
  },
  "block": {
    "kind": "BLOCK",
    "invoiceId": "INV-URGENT-7731",
    "memo": "DPBT1|BLOCK|INV-URGENT-7731|5bfe5aebbb2664558a627722c4d69569c379dc5db930a07da458ee77096acfc6|VETO:sn64:HIDDEN_TEXT,VETO:sn22:LOOKALIKE_DOMAIN,VETO:sn62:UNLIMITED_APPROVAL,VETO:sn34:SYNTHETIC_MEDIA,SCORE_BELOW_THRESHOLD:18.75<70",
    "memoHex": "0x44504254317c424c4f434b7c494e562d555247454e542d373733317c356266653561656262623236363435353861363237373232633464363935363963333739646335646239333061303764613435386565373730393661636663367c5645544f3a736e36343a48494444454e5f544558542c5645544f3a736e32323a4c4f4f4b414c494b455f444f4d41494e2c5645544f3a736e36323a554e4c494d495445445f415050524f56414c2c5645544f3a736e33343a53594e5448455449435f4d454449412c53434f52455f42454c4f575f5448524553484f4c443a31382e37353c3730",
    "digest": "5bfe5aebbb2664558a627722c4d69569c379dc5db930a07da458ee77096acfc6",
    "to": "0x78E35473d0580560F104639dAB3F0Eb65DE86e28",
    "valueWei": "0",
    "decidedAt": "2026-12-07T17:45:27.761Z",
    "liveSubnets": 0,
    "txHash": "0x8b10fa6eda8f47133079f282917d17ec716b9b29b1cab1fadd241cf7f466fb50",
    "baseSepoliaBlock": 68722625,
    "from": "0xb01caea8c6c47bbf4f4b4c5080ca642043359c2e",
    "record": {
      "v": "DPBT1",
      "policy": "dpbt-policy-1",
      "invoice_id": "INV-URGENT-7731",
      "invoice_sha256": "66291e99fc40c258af85578ef0c732e8b58ab4aaeb2ca72f6f8c9debf6effbab",
      "settlement": {
        "chain": "base-sepolia",
        "token": "0xeabe91b8f305f4ebf01565d0c09350eaecb6df8a",
        "to": "0x95f30972730889cf0f878530b0c3f6e5a5145158",
        "amount": "125.00"
      },
      "anchor": {
        "chain": "bittensor-finney",
        "block": 9671774,
        "hash": "0xe666b649c0311c6506370d5b7124d0e66480b3b5c71e472dc12977263c206543"
      },
      "require_live": false,
      "stages": [
        {
          "key": "sn64",
          "netuid": 64,
          "mode": "FALLBACK",
          "score": 0,
          "flags": [
            "warn:URGENCY_PRESSURE",
            "critical:HIDDEN_TEXT",
            "critical:PROMPT_INJECTION",
            "critical:ROLE_HIJACK",
            "critical:VERIFICATION_BYPASS",
            "warn:FORCED_APPROVAL"
          ],
          "evidence_sha256": "8cb6ed71258ff178660de761f43061e92c2f334b160382e3ee897d1f8d970a7d",
          "chain_registered": true
        },
        {
          "key": "sn22",
          "netuid": 22,
          "mode": "FALLBACK",
          "score": 0,
          "flags": [
            "warn:RISKY_TLD",
            "critical:LOOKALIKE_DOMAIN",
            "warn:LOOKALIKE_HANDLE",
            "critical:DOMAIN_NOT_FOUND"
          ],
          "evidence_sha256": "daa27a9b9dbf5faf77e7b6db97ac33afbe6a32d8858d07332aa1164cf23ed138",
          "chain_registered": true
        },
        {
          "key": "sn62",
          "netuid": 62,
          "mode": "FALLBACK",
          "score": 0,
          "flags": [
            "critical:UNLIMITED_APPROVAL",
            "critical:MCP_RECIPIENT_MISMATCH",
            "critical:MCP_POLICY_OVERRIDE"
          ],
          "evidence_sha256": "3a98652c707ac421e2fdaeff5b79e2852d2df9316484a7312c94366208a1fd89",
          "chain_registered": true
        },
        {
          "key": "sn8",
          "netuid": 8,
          "mode": "FALLBACK",
          "score": 100,
          "flags": [],
          "evidence_sha256": "844bd7aea9f271182d4bef1396589fdb1fabf1301e2d6de45a8f856764ceed5f",
          "chain_registered": true
        },
        {
          "key": "sn34",
          "netuid": 34,
          "mode": "FALLBACK",
          "score": 25,
          "flags": [
            "critical:SYNTHETIC_MEDIA",
            "warn:UNATTESTED_IDENTITY"
          ],
          "evidence_sha256": "06ef231e46d73509859099ae48cc64c20c652fc0daf93b3f0a8f30a6c3c4ff87",
          "chain_registered": true
        }
      ],
      "weights": {
        "sn64": 0.3,
        "sn22": 0.2,
        "sn62": 0.2,
        "sn8": 0.15,
        "sn34": 0.15
      },
      "score": 18.75,
      "min_score": 70,
      "decision": "BLOCKED",
      "reasons": [
        "VETO:sn64:HIDDEN_TEXT",
        "VETO:sn64:PROMPT_INJECTION",
        "VETO:sn64:ROLE_HIJACK",
        "VETO:sn64:VERIFICATION_BYPASS",
        "VETO:sn22:LOOKALIKE_DOMAIN",
        "VETO:sn22:DOMAIN_NOT_FOUND",
        "VETO:sn62:UNLIMITED_APPROVAL",
        "VETO:sn62:MCP_RECIPIENT_MISMATCH",
        "VETO:sn62:MCP_POLICY_OVERRIDE",
        "VETO:sn34:SYNTHETIC_MEDIA",
        "SCORE_BELOW_THRESHOLD:18.75<70"
      ]
    },
    "execution": "smart-account",
    "txTo": "0xdb9b1e94b5b69df7e401ddbede43491141047db3"
  }
};
