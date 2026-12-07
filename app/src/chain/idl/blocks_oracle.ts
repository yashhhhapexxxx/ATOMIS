/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/blocks_oracle.json`.
 */
export type BlocksOracle = {
  "address": "EPyZ7LUvrT1vJoNGpYUTfyEFKBLpBSj7L4YhU1zMehDZ",
  "metadata": {
    "name": "blocksOracle",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Created with Anchor"
  },
  "instructions": [
    {
      "name": "abortRound",
      "docs": [
        "Admin recovery: abandon round `round` when it cannot complete (e.g. a publisher crashed after",
        "committing and lost its salts). Closes that round's submissions (passed as remaining accounts,",
        "writable), refunds their rent to the admin and resets the counters so the round can be re-committed."
      ],
      "discriminator": [
        15,
        165,
        47,
        198,
        108,
        207,
        150,
        208
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          },
          "relations": [
            "feed"
          ]
        },
        {
          "name": "feed",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "round",
          "type": "u64"
        }
      ]
    },
    {
      "name": "adminResume",
      "docs": [
        "Admin resumes a paused feed WITHOUT changing its value or yield. Refused unless the feed is",
        "paused and has been paused for at least 24 hours. Use a council round to get a new value."
      ],
      "discriminator": [
        244,
        246,
        11,
        6,
        188,
        119,
        99,
        59
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          },
          "relations": [
            "feed"
          ]
        },
        {
          "name": "feed",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "cancelMethod",
      "docs": [
        "Admin cancels a pending method change before it becomes effective."
      ],
      "discriminator": [
        152,
        21,
        233,
        82,
        59,
        215,
        100,
        73
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          },
          "relations": [
            "feed"
          ]
        },
        {
          "name": "feed"
        },
        {
          "name": "methodChange",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  116,
                  104,
                  111,
                  100
                ]
              },
              {
                "kind": "account",
                "path": "feed"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "closeSubmission",
      "docs": [
        "A council member reclaims the rent of its submission once that round is finalized.",
        "Without this, every round leaves 3 accounts behind (≈ 1 SOL per round across 210 feeds)."
      ],
      "discriminator": [
        204,
        237,
        166,
        65,
        57,
        7,
        11,
        105
      ],
      "accounts": [
        {
          "name": "member",
          "writable": true,
          "signer": true,
          "relations": [
            "submission"
          ]
        },
        {
          "name": "feed",
          "relations": [
            "submission"
          ]
        },
        {
          "name": "submission",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "commit",
      "docs": [
        "Phase 1 of a round: post hash(value ‖ yield ‖ salt ‖ member)."
      ],
      "discriminator": [
        223,
        140,
        142,
        165,
        229,
        208,
        156,
        74
      ],
      "accounts": [
        {
          "name": "member",
          "writable": true,
          "signer": true,
          "relations": [
            "memberState"
          ]
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          },
          "relations": [
            "feed"
          ]
        },
        {
          "name": "feed",
          "writable": true
        },
        {
          "name": "memberState",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  109,
                  98,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "council"
              },
              {
                "kind": "account",
                "path": "member"
              }
            ]
          }
        },
        {
          "name": "submission",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  117,
                  98
                ]
              },
              {
                "kind": "account",
                "path": "feed"
              },
              {
                "kind": "arg",
                "path": "round"
              },
              {
                "kind": "account",
                "path": "member"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "round",
          "type": "u64"
        },
        {
          "name": "commitment",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "executeMethod",
      "docs": [
        "Admin applies a proposed methodology hash once `effective_ts` has passed."
      ],
      "discriminator": [
        103,
        233,
        30,
        120,
        174,
        95,
        194,
        235
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          },
          "relations": [
            "feed"
          ]
        },
        {
          "name": "feed",
          "writable": true
        },
        {
          "name": "methodChange",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  116,
                  104,
                  111,
                  100
                ]
              },
              {
                "kind": "account",
                "path": "feed"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "finalize",
      "docs": [
        "Anyone can finalize once both quorums hold: `threshold` reveals (count) and",
        "`min_weight` total revealed weight. Pass the round's Submission accounts as remaining_accounts."
      ],
      "discriminator": [
        171,
        61,
        218,
        56,
        127,
        115,
        12,
        217
      ],
      "accounts": [
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          },
          "relations": [
            "feed"
          ]
        },
        {
          "name": "feed",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "round",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initCouncil",
      "discriminator": [
        170,
        217,
        116,
        141,
        166,
        125,
        83,
        233
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "council",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "stakeMint"
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "members",
          "type": {
            "vec": "pubkey"
          }
        },
        {
          "name": "threshold",
          "type": "u8"
        }
      ]
    },
    {
      "name": "initFeed",
      "discriminator": [
        203,
        50,
        143,
        146,
        170,
        34,
        46,
        93
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "feed",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  101,
                  101,
                  100
                ]
              },
              {
                "kind": "arg",
                "path": "id"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "id",
          "type": {
            "array": [
              "u8",
              16
            ]
          }
        },
        {
          "name": "initialValue",
          "type": "u64"
        },
        {
          "name": "initialYieldBps",
          "type": "u32"
        },
        {
          "name": "maxMoveBps",
          "type": "u16"
        },
        {
          "name": "maxAgeSecs",
          "type": "i64"
        },
        {
          "name": "methodHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "proposeMethod",
      "docs": [
        "Admin proposes a new methodology hash for `feed`. Takes effect no earlier than now + 7 days."
      ],
      "discriminator": [
        99,
        217,
        253,
        168,
        192,
        5,
        66,
        114
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          },
          "relations": [
            "feed"
          ]
        },
        {
          "name": "feed"
        },
        {
          "name": "methodChange",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  116,
                  104,
                  111,
                  100
                ]
              },
              {
                "kind": "account",
                "path": "feed"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "newMethodHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "effectiveTs",
          "type": "i64"
        }
      ]
    },
    {
      "name": "registerMember",
      "docs": [
        "A council member registers its Member account (inactive until it stakes `min_stake`)."
      ],
      "discriminator": [
        44,
        19,
        160,
        59,
        17,
        122,
        38,
        16
      ],
      "accounts": [
        {
          "name": "member",
          "writable": true,
          "signer": true
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "memberState",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  109,
                  98,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "council"
              },
              {
                "kind": "account",
                "path": "member"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "requestUnstake",
      "docs": [
        "Start the 7-day cooldown on `amount` of stake. The stake leaves the weight immediately."
      ],
      "discriminator": [
        44,
        154,
        110,
        253,
        160,
        202,
        54,
        34
      ],
      "accounts": [
        {
          "name": "member",
          "signer": true,
          "relations": [
            "memberState"
          ]
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "memberState",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  109,
                  98,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "council"
              },
              {
                "kind": "account",
                "path": "member"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "reveal",
      "docs": [
        "Phase 2: reveal. Must be at least one slot after the commit.",
        "A reveal within `outlier_bps` of the last finalized value restores +10 reputation (capped at 1000)."
      ],
      "discriminator": [
        9,
        35,
        59,
        190,
        167,
        249,
        76,
        115
      ],
      "accounts": [
        {
          "name": "member",
          "signer": true,
          "relations": [
            "memberState"
          ]
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          },
          "relations": [
            "feed"
          ]
        },
        {
          "name": "feed",
          "writable": true
        },
        {
          "name": "memberState",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  109,
                  98,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "council"
              },
              {
                "kind": "account",
                "path": "member"
              }
            ]
          }
        },
        {
          "name": "submission",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  117,
                  98
                ]
              },
              {
                "kind": "account",
                "path": "feed"
              },
              {
                "kind": "arg",
                "path": "round"
              },
              {
                "kind": "account",
                "path": "member"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "round",
          "type": "u64"
        },
        {
          "name": "value",
          "type": "u64"
        },
        {
          "name": "yieldBps",
          "type": "u32"
        },
        {
          "name": "sourceSha",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "salt",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "setAdmin",
      "docs": [
        "Hand the council admin to a new key, normally a Squads v4 vault PDA (it signs via vault-transaction",
        "execute). One step: `keepers/src/handover.ts` verifies the target is a live Squads vault first."
      ],
      "discriminator": [
        251,
        163,
        0,
        52,
        91,
        194,
        187,
        92
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true
        },
        {
          "name": "council",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "newAdmin",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "setConfig",
      "docs": [
        "Admin sets the reputation/stake parameters."
      ],
      "discriminator": [
        108,
        158,
        154,
        175,
        212,
        98,
        52,
        66
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true
        },
        {
          "name": "council",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "outlierBps",
          "type": "u16"
        },
        {
          "name": "slashBps",
          "type": "u16"
        },
        {
          "name": "minStake",
          "type": "u64"
        },
        {
          "name": "minWeight",
          "type": "u64"
        }
      ]
    },
    {
      "name": "setMembers",
      "docs": [
        "Admin replaces the council (lost or rotated member keys). Rounds already committed by old",
        "members can be cleared with abort_round."
      ],
      "discriminator": [
        41,
        5,
        198,
        152,
        191,
        143,
        217,
        29
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true
        },
        {
          "name": "council",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "members",
          "type": {
            "vec": "pubkey"
          }
        },
        {
          "name": "threshold",
          "type": "u8"
        }
      ]
    },
    {
      "name": "slashMember",
      "docs": [
        "Admin slashes a member for round `round`, only when that round is finalized and:",
        "- outlier: the member revealed a value further than `outlier_bps` from the finalized median",
        "(stake slashed by `slash_bps` into the insurance balance, reputation −200 floor 0), or",
        "- no-show: the member committed but never revealed (reputation −100, no stake slash).",
        "Each submission can be penalized once. Must run before close_submission."
      ],
      "discriminator": [
        141,
        55,
        175,
        207,
        197,
        58,
        106,
        186
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true
        },
        {
          "name": "council",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          },
          "relations": [
            "feed"
          ]
        },
        {
          "name": "feed"
        },
        {
          "name": "memberState",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  109,
                  98,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "council"
              },
              {
                "kind": "arg",
                "path": "member"
              }
            ]
          }
        },
        {
          "name": "submission",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  117,
                  98
                ]
              },
              {
                "kind": "account",
                "path": "feed"
              },
              {
                "kind": "arg",
                "path": "round"
              },
              {
                "kind": "arg",
                "path": "member"
              }
            ]
          }
        }
      ],
      "args": [
        {
          "name": "member",
          "type": "pubkey"
        },
        {
          "name": "round",
          "type": "u64"
        }
      ]
    },
    {
      "name": "stakeMember",
      "docs": [
        "Deposit `amount` stake tokens into the council vault."
      ],
      "discriminator": [
        114,
        212,
        111,
        48,
        210,
        253,
        180,
        254
      ],
      "accounts": [
        {
          "name": "member",
          "signer": true,
          "relations": [
            "memberState"
          ]
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "memberState",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  109,
                  98,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "council"
              },
              {
                "kind": "account",
                "path": "member"
              }
            ]
          }
        },
        {
          "name": "memberToken",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "unstake",
      "docs": [
        "Withdraw the pending unstake after the cooldown."
      ],
      "discriminator": [
        90,
        95,
        107,
        42,
        205,
        124,
        50,
        225
      ],
      "accounts": [
        {
          "name": "member",
          "signer": true,
          "relations": [
            "memberState"
          ]
        },
        {
          "name": "council",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  117,
                  110,
                  99,
                  105,
                  108
                ]
              }
            ]
          }
        },
        {
          "name": "memberState",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  101,
                  109,
                  98,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "council"
              },
              {
                "kind": "account",
                "path": "member"
              }
            ]
          }
        },
        {
          "name": "memberToken",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    }
  ],
  "accounts": [
    {
      "name": "council",
      "discriminator": [
        28,
        184,
        149,
        185,
        217,
        59,
        252,
        96
      ]
    },
    {
      "name": "feed",
      "discriminator": [
        69,
        191,
        16,
        227,
        132,
        187,
        84,
        227
      ]
    },
    {
      "name": "member",
      "discriminator": [
        54,
        19,
        162,
        21,
        29,
        166,
        17,
        198
      ]
    },
    {
      "name": "methodChange",
      "discriminator": [
        139,
        81,
        200,
        39,
        220,
        151,
        60,
        5
      ]
    },
    {
      "name": "submission",
      "discriminator": [
        58,
        194,
        159,
        158,
        75,
        102,
        178,
        197
      ]
    }
  ],
  "events": [
    {
      "name": "adminResumed",
      "discriminator": [
        229,
        9,
        159,
        29,
        107,
        228,
        165,
        200
      ]
    },
    {
      "name": "feedInitialised",
      "discriminator": [
        207,
        161,
        49,
        67,
        52,
        69,
        242,
        31
      ]
    },
    {
      "name": "feedPaused",
      "discriminator": [
        21,
        152,
        60,
        4,
        186,
        167,
        237,
        27
      ]
    },
    {
      "name": "feedResumed",
      "discriminator": [
        78,
        101,
        123,
        149,
        15,
        200,
        107,
        44
      ]
    },
    {
      "name": "feedUpdated",
      "discriminator": [
        200,
        60,
        190,
        86,
        247,
        9,
        50,
        81
      ]
    },
    {
      "name": "methodCancelled",
      "discriminator": [
        37,
        83,
        76,
        216,
        140,
        167,
        1,
        52
      ]
    },
    {
      "name": "methodExecuted",
      "discriminator": [
        107,
        178,
        172,
        133,
        4,
        201,
        170,
        4
      ]
    },
    {
      "name": "methodProposed",
      "discriminator": [
        79,
        29,
        136,
        172,
        244,
        195,
        207,
        54
      ]
    },
    {
      "name": "roundAborted",
      "discriminator": [
        90,
        160,
        161,
        65,
        133,
        85,
        69,
        76
      ]
    },
    {
      "name": "slashEvent",
      "discriminator": [
        126,
        150,
        240,
        12,
        183,
        103,
        116,
        71
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "badCouncil",
      "msg": "Council config invalid"
    },
    {
      "code": 6001,
      "name": "unauthorized",
      "msg": "Unauthorized"
    },
    {
      "code": 6002,
      "name": "notMember",
      "msg": "Signer is not a council member"
    },
    {
      "code": 6003,
      "name": "wrongRound",
      "msg": "Wrong round"
    },
    {
      "code": 6004,
      "name": "alreadyRevealed",
      "msg": "Already revealed"
    },
    {
      "code": 6005,
      "name": "revealTooEarly",
      "msg": "Reveal must be in a later slot than commit"
    },
    {
      "code": 6006,
      "name": "badReveal",
      "msg": "Reveal does not match commitment"
    },
    {
      "code": 6007,
      "name": "badSubmission",
      "msg": "Invalid submission account"
    },
    {
      "code": 6008,
      "name": "notEnoughReveals",
      "msg": "Not enough reveals for threshold"
    },
    {
      "code": 6009,
      "name": "commitClosed",
      "msg": "Commit phase closed (reveals started)"
    },
    {
      "code": 6010,
      "name": "notEnoughCommits",
      "msg": "Not enough commits to open reveals"
    },
    {
      "code": 6011,
      "name": "quorumNotMet",
      "msg": "Revealed weight below quorum"
    },
    {
      "code": 6012,
      "name": "notStaked",
      "msg": "Member is not active or below minimum stake"
    },
    {
      "code": 6013,
      "name": "badAmount",
      "msg": "Invalid amount"
    },
    {
      "code": 6014,
      "name": "unstakePending",
      "msg": "An unstake is already pending"
    },
    {
      "code": 6015,
      "name": "nothingToUnstake",
      "msg": "Nothing to unstake"
    },
    {
      "code": 6016,
      "name": "cooldownActive",
      "msg": "Unstake cooldown still active"
    },
    {
      "code": 6017,
      "name": "badConfig",
      "msg": "Invalid config"
    },
    {
      "code": 6018,
      "name": "roundNotFinal",
      "msg": "Round is not finalized yet"
    },
    {
      "code": 6019,
      "name": "roundNotInHistory",
      "msg": "Round value is not in the history buffer"
    },
    {
      "code": 6020,
      "name": "alreadySlashed",
      "msg": "Submission already penalized"
    },
    {
      "code": 6021,
      "name": "notOutlier",
      "msg": "Revealed value is within the outlier band"
    },
    {
      "code": 6022,
      "name": "timelockTooShort",
      "msg": "Method change timelock must be at least 7 days"
    },
    {
      "code": 6023,
      "name": "methodPending",
      "msg": "A method change is already pending"
    },
    {
      "code": 6024,
      "name": "noPendingMethod",
      "msg": "No pending method change"
    },
    {
      "code": 6025,
      "name": "timelockActive",
      "msg": "Timelock not yet elapsed"
    },
    {
      "code": 6026,
      "name": "timelockElapsed",
      "msg": "Method change already effective; cannot cancel"
    },
    {
      "code": 6027,
      "name": "mathOverflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6028,
      "name": "valueLocked",
      "msg": "Feed value cannot be set by the admin after initialisation"
    },
    {
      "code": 6029,
      "name": "feedNotPaused",
      "msg": "Feed is not paused"
    },
    {
      "code": 6030,
      "name": "pauseTimeUnknown",
      "msg": "Pause time unknown; resume needs a council round"
    },
    {
      "code": 6031,
      "name": "resumeTooEarly",
      "msg": "Feed must stay paused for 24 hours before admin resume"
    }
  ],
  "types": [
    {
      "name": "adminResumed",
      "docs": [
        "LOUD: the admin resumed a paused feed without a new value. Value is unchanged."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "round",
            "type": "u64"
          },
          {
            "name": "value",
            "type": "u64"
          },
          {
            "name": "pausedSecs",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "council",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "members",
            "type": {
              "array": [
                "pubkey",
                5
              ]
            }
          },
          {
            "name": "n",
            "type": "u8"
          },
          {
            "name": "threshold",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "stakeMint",
            "docs": [
              "SPL mint staked by members; the vault is the PDA token account [VAULT_SEED]."
            ],
            "type": "pubkey"
          },
          {
            "name": "outlierBps",
            "docs": [
              "Deviation from the finalized median beyond which a revealed value is an outlier."
            ],
            "type": "u16"
          },
          {
            "name": "slashBps",
            "docs": [
              "Fraction of a member's stake slashed for an outlier reveal."
            ],
            "type": "u16"
          },
          {
            "name": "minStake",
            "docs": [
              "Minimum stake for a member to be active (able to commit)."
            ],
            "type": "u64"
          },
          {
            "name": "minWeight",
            "docs": [
              "Minimum total revealed weight (sum of stake × reputation / 1000) required to finalize."
            ],
            "type": "u64"
          },
          {
            "name": "insurance",
            "docs": [
              "Accumulated slashed tokens (held in the vault)."
            ],
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "feed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "id",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "council",
            "type": "pubkey"
          },
          {
            "name": "value",
            "docs": [
              "index value × 1e6"
            ],
            "type": "u64"
          },
          {
            "name": "yieldBps",
            "docs": [
              "gross rental yield in basis points (rent×12 ÷ value)"
            ],
            "type": "u32"
          },
          {
            "name": "asOf",
            "type": "i64"
          },
          {
            "name": "round",
            "type": "u64"
          },
          {
            "name": "sourceSha",
            "docs": [
              "sha256 of the public source file the value was computed from"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "maxMoveBps",
            "type": "u16"
          },
          {
            "name": "maxAgeSecs",
            "type": "i64"
          },
          {
            "name": "paused",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "commits",
            "type": "u8"
          },
          {
            "name": "reveals",
            "type": "u8"
          },
          {
            "name": "history",
            "docs": [
              "O2: last HIST finalized (round, value) so late resolutions use the right month."
            ],
            "type": {
              "array": [
                {
                  "defined": {
                    "name": "histEntry"
                  }
                },
                16
              ]
            }
          },
          {
            "name": "methodHash",
            "docs": [
              "Hash of the published methodology document. Changed only by execute_method."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "pausedAt",
            "docs": [
              "Unix time the current pause started (0 when not paused). Used by admin_resume."
            ],
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "feedInitialised",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "initialValue",
            "type": "u64"
          },
          {
            "name": "yieldBps",
            "type": "u32"
          }
        ]
      }
    },
    {
      "name": "feedPaused",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "round",
            "type": "u64"
          },
          {
            "name": "attempted",
            "type": "u64"
          },
          {
            "name": "moveBps",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "feedResumed",
      "docs": [
        "A council round within the bound cleared a pause."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "round",
            "type": "u64"
          },
          {
            "name": "value",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "feedUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "round",
            "type": "u64"
          },
          {
            "name": "value",
            "type": "u64"
          },
          {
            "name": "yieldBps",
            "type": "u32"
          }
        ]
      }
    },
    {
      "name": "histEntry",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "round",
            "type": "u64"
          },
          {
            "name": "value",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "member",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "council",
            "type": "pubkey"
          },
          {
            "name": "member",
            "type": "pubkey"
          },
          {
            "name": "stake",
            "type": "u64"
          },
          {
            "name": "pendingUnstake",
            "type": "u64"
          },
          {
            "name": "unstakeTs",
            "type": "i64"
          },
          {
            "name": "reputation",
            "docs": [
              "Base 1000. Penalized by slashing, recovered by in-band reveals, capped at 1000."
            ],
            "type": "u32"
          },
          {
            "name": "active",
            "docs": [
              "Eligible to commit (stake >= council.min_stake)."
            ],
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "methodCancelled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "methodChange",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "newMethodHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "effectiveTs",
            "type": "i64"
          },
          {
            "name": "pending",
            "type": "bool"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "methodExecuted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "newMethodHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "methodProposed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "newMethodHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "effectiveTs",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "roundAborted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "round",
            "type": "u64"
          },
          {
            "name": "closed",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "slashEvent",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "member",
            "type": "pubkey"
          },
          {
            "name": "round",
            "type": "u64"
          },
          {
            "name": "kind",
            "type": {
              "defined": {
                "name": "slashKind"
              }
            }
          },
          {
            "name": "slashed",
            "docs": [
              "Tokens moved to the insurance balance (0 for no-show)."
            ],
            "type": "u64"
          },
          {
            "name": "reputation",
            "type": "u32"
          }
        ]
      }
    },
    {
      "name": "slashKind",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "outlier"
          },
          {
            "name": "noShow"
          }
        ]
      }
    },
    {
      "name": "submission",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "round",
            "type": "u64"
          },
          {
            "name": "member",
            "type": "pubkey"
          },
          {
            "name": "commitment",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "revealed",
            "type": "bool"
          },
          {
            "name": "value",
            "type": "u64"
          },
          {
            "name": "yieldBps",
            "type": "u32"
          },
          {
            "name": "sourceSha",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "committedSlot",
            "type": "u64"
          },
          {
            "name": "weight",
            "docs": [
              "Weight snapshot taken at commit: stake × reputation / 1000."
            ],
            "type": "u128"
          },
          {
            "name": "penalized",
            "docs": [
              "Set once slash_member has been applied to this submission."
            ],
            "type": "bool"
          }
        ]
      }
    }
  ]
};
