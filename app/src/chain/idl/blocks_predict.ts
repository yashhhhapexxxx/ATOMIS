/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/blocks_predict.json`.
 */
export type BlocksPredict = {
  "address": "2ERnunrk3mkB2Mpds5aM3KTZLtesQSASHNddE6KEmiwi",
  "metadata": {
    "name": "blocksPredict",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Created with Anchor"
  },
  "instructions": [
    {
      "name": "buy",
      "docs": [
        "Spend `amount` USDC on YES (or NO). Slippage guard: `min_shares`."
      ],
      "discriminator": [
        102,
        6,
        61,
        18,
        1,
        218,
        235,
        234
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "feed",
          "relations": [
            "market"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "shares",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  97,
                  114,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true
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
          "name": "yes",
          "type": "bool"
        },
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "minShares",
          "type": "u64"
        }
      ]
    },
    {
      "name": "commitBet",
      "docs": [
        "Commit `commit_hash = sha256(yes || amount || min_shares || salt || owner)` and escrow `deposit`."
      ],
      "discriminator": [
        111,
        3,
        143,
        39,
        141,
        158,
        225,
        91
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "feed",
          "relations": [
            "market"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "sealed",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  97,
                  108,
                  101,
                  100
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "arg",
                "path": "nonce"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true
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
          "name": "nonce",
          "type": "u64"
        },
        {
          "name": "commitHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "deposit",
          "type": "u64"
        }
      ]
    },
    {
      "name": "createMarket",
      "docs": [
        "Create a market and seed the pm-AMM at probability `p0_bps`."
      ],
      "discriminator": [
        103,
        226,
        97,
        235,
        200,
        188,
        251,
        254
      ],
      "accounts": [
        {
          "name": "creator",
          "writable": true,
          "signer": true
        },
        {
          "name": "feed"
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "market",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  109
                ]
              },
              {
                "kind": "account",
                "path": "feed"
              },
              {
                "kind": "arg",
                "path": "roundTarget"
              },
              {
                "kind": "arg",
                "path": "strikeBps"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  109,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          }
        },
        {
          "name": "creatorUsdc",
          "writable": true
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
          "name": "roundTarget",
          "type": "u64"
        },
        {
          "name": "strikeBps",
          "type": "i32"
        },
        {
          "name": "expiryTs",
          "type": "i64"
        },
        {
          "name": "liquidityL",
          "type": "u64"
        },
        {
          "name": "p0Bps",
          "type": "u16"
        }
      ]
    },
    {
      "name": "createParlay",
      "docs": [
        "Fixed-odds parlay: payout = stake × Π(1/p_i) × (1 − edge). Leg markets via remaining_accounts."
      ],
      "discriminator": [
        127,
        36,
        125,
        173,
        162,
        128,
        246,
        207
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "pool",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "parlay",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  97,
                  114,
                  108,
                  97,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "arg",
                "path": "nonce"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true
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
          "name": "nonce",
          "type": "u64"
        },
        {
          "name": "picks",
          "type": {
            "vec": "bool"
          }
        },
        {
          "name": "stake",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initParlayPool",
      "discriminator": [
        161,
        15,
        239,
        83,
        37,
        6,
        241,
        126
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  97,
                  114,
                  108,
                  97,
                  121,
                  95,
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  97,
                  114,
                  108,
                  97,
                  121,
                  95,
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "pool"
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
      "args": []
    },
    {
      "name": "redeem",
      "docs": [
        "Winning shares pay 1 USDC each (a voided market pays $0.50 per YES or NO share)."
      ],
      "discriminator": [
        184,
        12,
        86,
        149,
        70,
        196,
        97,
        225
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "shares"
          ]
        },
        {
          "name": "market",
          "writable": true,
          "relations": [
            "shares"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "shares",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  97,
                  114,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "redeemFor",
      "docs": [
        "Permissionless payout after resolution. Anyone (normally the keeper) can call it, but the USDC can only",
        "go to a token account owned by the shares' owner, and the closed account's rent goes back to the owner."
      ],
      "discriminator": [
        98,
        224,
        121,
        78,
        193,
        242,
        79,
        135
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "relations": [
            "shares"
          ]
        },
        {
          "name": "market",
          "writable": true,
          "relations": [
            "shares"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "shares",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  97,
                  114,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        },
        {
          "name": "ownerUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "refundSealed",
      "docs": [
        "After expiry, an owner who never revealed reclaims the full escrowed deposit."
      ],
      "discriminator": [
        186,
        136,
        94,
        2,
        128,
        43,
        28,
        211
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "sealed"
          ]
        },
        {
          "name": "market",
          "writable": true,
          "relations": [
            "sealed"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "sealed",
          "docs": [
            "closed after refund: rent goes back to the owner"
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  97,
                  108,
                  101,
                  100
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "arg",
                "path": "nonce"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "nonce",
          "type": "u64"
        }
      ]
    },
    {
      "name": "resolve",
      "docs": [
        "Permissionless: once the oracle has reached the target round."
      ],
      "discriminator": [
        246,
        150,
        236,
        206,
        108,
        63,
        58,
        10
      ],
      "accounts": [
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "feed",
          "relations": [
            "market"
          ]
        }
      ],
      "args": []
    },
    {
      "name": "revealBet",
      "docs": [
        "Reveal a sealed bet while the market is open (before expiry and before the print).",
        "Runs the same pm-AMM buy as `buy`; the unused part of the deposit is refunded."
      ],
      "discriminator": [
        220,
        196,
        238,
        74,
        251,
        173,
        124,
        42
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "sealed"
          ]
        },
        {
          "name": "market",
          "writable": true,
          "relations": [
            "sealed"
          ]
        },
        {
          "name": "feed",
          "relations": [
            "market"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "shares",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  97,
                  114,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        },
        {
          "name": "sealed",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  101,
                  97,
                  108,
                  101,
                  100
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "arg",
                "path": "nonce"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true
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
          "name": "nonce",
          "type": "u64"
        },
        {
          "name": "yes",
          "type": "bool"
        },
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "minShares",
          "type": "u64"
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
      "name": "sell",
      "discriminator": [
        51,
        230,
        133,
        164,
        1,
        127,
        131,
        173
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "feed",
          "relations": [
            "market"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "shares",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  97,
                  114,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "market"
              },
              {
                "kind": "account",
                "path": "owner"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true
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
          "name": "yes",
          "type": "bool"
        },
        {
          "name": "shares",
          "type": "u64"
        },
        {
          "name": "minUsdc",
          "type": "u64"
        }
      ]
    },
    {
      "name": "settleParlay",
      "docs": [
        "Permissionless once every leg is resolved. Pays the owner if all picks hit."
      ],
      "discriminator": [
        51,
        60,
        177,
        79,
        214,
        52,
        6,
        22
      ],
      "accounts": [
        {
          "name": "pool",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "parlay",
          "docs": [
            "closed after settling: rent goes back to the bettor"
          ],
          "writable": true
        },
        {
          "name": "owner",
          "writable": true,
          "relations": [
            "parlay"
          ]
        },
        {
          "name": "ownerUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "sweep",
      "docs": [
        "Creator takes back what is left after every winning share is covered."
      ],
      "discriminator": [
        40,
        23,
        234,
        175,
        14,
        61,
        154,
        177
      ],
      "accounts": [
        {
          "name": "creator",
          "signer": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "creatorUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "voidMarket",
      "docs": [
        "Permissionless safety valve: the print this market waits for can no longer arrive",
        "(target value fell out of the feed history, or the feed stalled/was delisted for 45 days",
        "past expiry). Every YES and NO share then redeems at $0.50 — solvent because the vault",
        "always holds ≥ max(yes_out, no_out) ≥ (yes_out + no_out) / 2."
      ],
      "discriminator": [
        243,
        175,
        46,
        124,
        95,
        101,
        39,
        69
      ],
      "accounts": [
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "feed",
          "relations": [
            "market"
          ]
        }
      ],
      "args": []
    }
  ],
  "accounts": [
    {
      "name": "parlay",
      "discriminator": [
        122,
        11,
        112,
        152,
        79,
        17,
        172,
        36
      ]
    },
    {
      "name": "parlayPool",
      "discriminator": [
        238,
        224,
        165,
        11,
        189,
        197,
        129,
        22
      ]
    },
    {
      "name": "pmMarket",
      "discriminator": [
        217,
        136,
        55,
        107,
        177,
        130,
        175,
        10
      ]
    },
    {
      "name": "sealedBet",
      "discriminator": [
        4,
        121,
        86,
        59,
        189,
        100,
        36,
        220
      ]
    },
    {
      "name": "userShares",
      "discriminator": [
        148,
        201,
        81,
        76,
        109,
        139,
        152,
        190
      ]
    }
  ],
  "events": [
    {
      "name": "marketCreated",
      "discriminator": [
        88,
        184,
        130,
        231,
        226,
        84,
        6,
        58
      ]
    },
    {
      "name": "parlayCreated",
      "discriminator": [
        11,
        70,
        72,
        134,
        98,
        195,
        108,
        85
      ]
    },
    {
      "name": "parlaySettled",
      "discriminator": [
        143,
        27,
        37,
        15,
        205,
        154,
        47,
        216
      ]
    },
    {
      "name": "redeemed",
      "discriminator": [
        14,
        29,
        183,
        71,
        31,
        165,
        107,
        38
      ]
    },
    {
      "name": "resolved",
      "discriminator": [
        148,
        46,
        187,
        66,
        35,
        1,
        255,
        147
      ]
    },
    {
      "name": "sealedCommitted",
      "discriminator": [
        46,
        130,
        7,
        29,
        79,
        252,
        138,
        138
      ]
    },
    {
      "name": "sealedRefunded",
      "discriminator": [
        39,
        9,
        180,
        18,
        2,
        234,
        121,
        19
      ]
    },
    {
      "name": "sealedRevealed",
      "discriminator": [
        193,
        150,
        66,
        200,
        243,
        116,
        131,
        240
      ]
    },
    {
      "name": "traded",
      "discriminator": [
        225,
        202,
        73,
        175,
        147,
        43,
        160,
        150
      ]
    },
    {
      "name": "voided",
      "discriminator": [
        32,
        48,
        163,
        95,
        71,
        91,
        86,
        179
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "badParams",
      "msg": "Bad parameters"
    },
    {
      "code": 6001,
      "name": "closed",
      "msg": "Market closed"
    },
    {
      "code": 6002,
      "name": "slippage",
      "msg": "Slippage exceeded"
    },
    {
      "code": 6003,
      "name": "notEnoughShares",
      "msg": "Not enough shares"
    },
    {
      "code": 6004,
      "name": "notReady",
      "msg": "Oracle has not reached the target round"
    },
    {
      "code": 6005,
      "name": "poolFull",
      "msg": "Parlay pool cannot cover this payout"
    },
    {
      "code": 6006,
      "name": "insolvent",
      "msg": "Market vault would not cover all winning shares"
    },
    {
      "code": 6007,
      "name": "correlatedLegs",
      "msg": "Parlay legs must be on different tiles"
    },
    {
      "code": 6008,
      "name": "notVoidable",
      "msg": "Market can still resolve: not voidable yet"
    },
    {
      "code": 6009,
      "name": "alreadyRevealed",
      "msg": "Sealed bet already revealed"
    },
    {
      "code": 6010,
      "name": "badReveal",
      "msg": "Reveal does not match the commitment"
    },
    {
      "code": 6011,
      "name": "refundNotYet",
      "msg": "Sealed bet can only be refunded after expiry and if never revealed"
    }
  ],
  "types": [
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
      "name": "marketCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "roundTarget",
            "type": "u64"
          },
          {
            "name": "strikeBps",
            "type": "i32"
          },
          {
            "name": "refValue",
            "type": "u64"
          },
          {
            "name": "expiryTs",
            "type": "i64"
          },
          {
            "name": "p0Bps",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "parlay",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "n",
            "type": "u8"
          },
          {
            "name": "legs",
            "type": {
              "array": [
                "pubkey",
                4
              ]
            }
          },
          {
            "name": "picks",
            "type": {
              "array": [
                "bool",
                4
              ]
            }
          },
          {
            "name": "stake",
            "type": "u64"
          },
          {
            "name": "payout",
            "type": "u64"
          },
          {
            "name": "settled",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "parlayCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "parlay",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "legs",
            "type": "u8"
          },
          {
            "name": "stake",
            "type": "u64"
          },
          {
            "name": "payout",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "parlayPool",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "reserved",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "parlaySettled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "parlay",
            "type": "pubkey"
          },
          {
            "name": "won",
            "type": "bool"
          },
          {
            "name": "payout",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "pmMarket",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "creator",
            "type": "pubkey"
          },
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "refValue",
            "type": "u64"
          },
          {
            "name": "strikeBps",
            "type": "i32"
          },
          {
            "name": "roundTarget",
            "type": "u64"
          },
          {
            "name": "openTs",
            "type": "i64"
          },
          {
            "name": "expiryTs",
            "type": "i64"
          },
          {
            "name": "l",
            "docs": [
              "pm-AMM liquidity parameter (USDC units)"
            ],
            "type": "f64"
          },
          {
            "name": "d",
            "docs": [
              "pm-AMM score state d = y − x (USDC units)"
            ],
            "type": "f64"
          },
          {
            "name": "yesOut",
            "type": "u64"
          },
          {
            "name": "noOut",
            "type": "u64"
          },
          {
            "name": "volume",
            "type": "u64"
          },
          {
            "name": "resolved",
            "type": "bool"
          },
          {
            "name": "outcomeYes",
            "type": "bool"
          },
          {
            "name": "resolvedValue",
            "type": "u64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "voided",
            "docs": [
              "set by void_market: every share redeems at $0.50"
            ],
            "type": "bool"
          },
          {
            "name": "lastTradeSlot",
            "docs": [
              "slot of the last buy/sell. Parlays refuse legs priced in the same slot as a trade (P3)."
            ],
            "type": "u64"
          },
          {
            "name": "sealedDeposits",
            "docs": [
              "escrowed deposits of sealed bets not yet revealed or refunded. Liability, not collateral."
            ],
            "type": "u64"
          },
          {
            "name": "refP",
            "docs": [
              "Parlay reference price: YES price snapshot taken from the pre-trade state. Refreshed by a",
              "buy/sell/reveal only when `REF_INTERVAL_SECS` has passed since `ref_ts`. Parlays price legs from this."
            ],
            "type": "f64"
          },
          {
            "name": "refTs",
            "docs": [
              "unix time of the last reference snapshot"
            ],
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "redeemed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "yes",
            "type": "u64"
          },
          {
            "name": "no",
            "type": "u64"
          },
          {
            "name": "payout",
            "type": "u64"
          },
          {
            "name": "outcomeYes",
            "type": "bool"
          },
          {
            "name": "voided",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "resolved",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "outcomeYes",
            "type": "bool"
          },
          {
            "name": "value",
            "type": "u64"
          },
          {
            "name": "threshold",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "sealedBet",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "commitHash",
            "docs": [
              "sha256(yes || amount || min_shares || salt || owner)"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "deposit",
            "docs": [
              "full USDC escrowed in the market vault at commit"
            ],
            "type": "u64"
          },
          {
            "name": "revealed",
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
      "name": "sealedCommitted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "deposit",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "sealedRefunded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "deposit",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "sealedRevealed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "yes",
            "type": "bool"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "refund",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "traded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "yes",
            "type": "bool"
          },
          {
            "name": "buy",
            "type": "bool"
          },
          {
            "name": "usdc",
            "type": "u64"
          },
          {
            "name": "shares",
            "type": "u64"
          },
          {
            "name": "priceYesBps",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "userShares",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "yes",
            "type": "u64"
          },
          {
            "name": "no",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "voided",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "feedRound",
            "type": "u64"
          },
          {
            "name": "roundTarget",
            "type": "u64"
          }
        ]
      }
    }
  ]
};
