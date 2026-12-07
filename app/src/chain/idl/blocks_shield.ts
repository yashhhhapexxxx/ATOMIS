/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/blocks_shield.json`.
 */
export type BlocksShield = {
  "address": "2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu",
  "metadata": {
    "name": "blocksShield",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Created with Anchor"
  },
  "instructions": [
    {
      "name": "applyOpacity",
      "docs": [
        "Permissionless: re-derives score, leverage cap and spread for a feed and emits OpacityUpdated.",
        "",
        "The leverage cap is only STORED on the Opacity account. Enforcing it in blocks_perps would",
        "need either (a) `set_params` to accept a CPI signer that shield can control (e.g. make the",
        "market admin a shield PDA, or add an `apply_leverage_cap` ix that takes a signed",
        "`Opacity` account and writes `max_leverage`), or (b) a `max_leverage` check in",
        "`open_position` that reads the Opacity PDA. Neither is done here (perps is out of scope)."
      ],
      "discriminator": [
        218,
        148,
        99,
        11,
        125,
        80,
        17,
        253
      ],
      "accounts": [
        {
          "name": "feed"
        },
        {
          "name": "opacity",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  112,
                  97,
                  99,
                  105,
                  116,
                  121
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
      "name": "claimRoyalties",
      "docs": [
        "Permissionless to call, but the owner must sign. Pays the owner's share of a closed epoch:",
        "floor(epoch funded × owner count / epoch total submissions). Once per owner per epoch."
      ],
      "discriminator": [
        238,
        21,
        168,
        30,
        248,
        242,
        60,
        166
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "contributor"
          ]
        },
        {
          "name": "feed",
          "relations": [
            "contributor"
          ]
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  111,
                  121,
                  97,
                  108,
                  116,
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
                "path": "feed"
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
                  114,
                  111,
                  121,
                  97,
                  108,
                  116,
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
                "path": "feed"
              }
            ]
          }
        },
        {
          "name": "contributor",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  116,
                  114,
                  105,
                  98,
                  117,
                  116,
                  111,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "feed"
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "arg",
                "path": "epoch"
              }
            ]
          }
        },
        {
          "name": "epochTotals",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  112,
                  111,
                  99,
                  104,
                  95,
                  116,
                  111,
                  116,
                  97,
                  108,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "feed"
              },
              {
                "kind": "arg",
                "path": "epoch"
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
      "args": [
        {
          "name": "epoch",
          "type": "u32"
        }
      ]
    },
    {
      "name": "fundRoyalties",
      "docs": [
        "Permissionless: any signer adds USDC to a feed's royalty vault. Funds go into the",
        "current epoch's bucket (`epoch` must be the current epoch), so they are only claimable",
        "once that epoch has closed. Routing perps fees here is a later integration (not done)."
      ],
      "discriminator": [
        67,
        83,
        117,
        105,
        193,
        62,
        179,
        109
      ],
      "accounts": [
        {
          "name": "funder",
          "writable": true,
          "signer": true
        },
        {
          "name": "feed"
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  114,
                  111,
                  121,
                  97,
                  108,
                  116,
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
                "path": "feed"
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
                  114,
                  111,
                  121,
                  97,
                  108,
                  116,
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
                "path": "feed"
              }
            ]
          }
        },
        {
          "name": "funderUsdc",
          "writable": true
        },
        {
          "name": "epochTotals",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  112,
                  111,
                  99,
                  104,
                  95,
                  116,
                  111,
                  116,
                  97,
                  108,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "feed"
              },
              {
                "kind": "arg",
                "path": "epoch"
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
          "name": "epoch",
          "type": "u32"
        },
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initConfig",
      "discriminator": [
        23,
        235,
        115,
        232,
        168,
        96,
        1,
        231
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  105,
                  101,
                  108,
                  100,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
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
          "name": "attestor",
          "type": "pubkey"
        }
      ]
    },
    {
      "name": "initOpacity",
      "docs": [
        "Permissionless: creates the Opacity account for a feed at the fully opaque default",
        "(0 proven submissions, score 10000). Fails if it already exists."
      ],
      "discriminator": [
        209,
        214,
        119,
        73,
        67,
        117,
        32,
        127
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "feed"
        },
        {
          "name": "opacity",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  112,
                  97,
                  99,
                  105,
                  116,
                  121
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
      "args": []
    },
    {
      "name": "initRoyaltyPool",
      "docs": [
        "Permissionless: creates the royalty pool for a feed and its USDC vault. The USDC mint is",
        "taken from the feed's perps Market, so the pool can only hold the market's collateral mint."
      ],
      "discriminator": [
        163,
        84,
        219,
        193,
        109,
        119,
        4,
        152
      ],
      "accounts": [
        {
          "name": "payer",
          "writable": true,
          "signer": true
        },
        {
          "name": "feed",
          "relations": [
            "market"
          ]
        },
        {
          "name": "market",
          "docs": [
            "The feed's perps market; supplies the USDC mint for the vault."
          ]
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
                  114,
                  111,
                  121,
                  97,
                  108,
                  116,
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
                "path": "feed"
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
                  114,
                  111,
                  121,
                  97,
                  108,
                  116,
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
                "path": "feed"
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
      "name": "openShield",
      "docs": [
        "One-click hedge: short the city perp, notional = midpoint × hedge_ratio, at `leverage`."
      ],
      "discriminator": [
        103,
        225,
        237,
        125,
        209,
        216,
        105,
        253
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "proof"
          ]
        },
        {
          "name": "proof",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  119,
                  110,
                  101,
                  114,
                  95,
                  112,
                  114,
                  111,
                  111,
                  102
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "account",
                "path": "feed"
              }
            ]
          }
        },
        {
          "name": "stats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  101,
                  101,
                  100,
                  95,
                  115,
                  116,
                  97,
                  116,
                  115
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
          "name": "feed",
          "relations": [
            "proof",
            "market"
          ]
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "ownerUsdc",
          "writable": true
        },
        {
          "name": "perpsProgram",
          "address": "CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA"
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
          "name": "hedgeRatioBps",
          "type": "u16"
        },
        {
          "name": "leverage",
          "type": "u8"
        }
      ]
    },
    {
      "name": "registerOwnerProof",
      "docs": [
        "Owner + attestor sign. Stores only the commitment and the public range."
      ],
      "discriminator": [
        207,
        17,
        216,
        159,
        221,
        186,
        59,
        184
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "attestor",
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  105,
                  101,
                  108,
                  100,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "feed"
        },
        {
          "name": "proof",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  119,
                  110,
                  101,
                  114,
                  95,
                  112,
                  114,
                  111,
                  111,
                  102
                ]
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "account",
                "path": "feed"
              }
            ]
          }
        },
        {
          "name": "stats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  101,
                  101,
                  100,
                  95,
                  115,
                  116,
                  97,
                  116,
                  115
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
          "name": "commitment",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "lo",
          "type": "u64"
        },
        {
          "name": "hi",
          "type": "u64"
        },
        {
          "name": "kind",
          "type": "u8"
        }
      ]
    },
    {
      "name": "submitData",
      "docs": [
        "A proven owner adds one attested data point (e.g. monthly rent) for this tile.",
        "Also counts it as a proven submission on the tile's Opacity account (created on first use).",
        "`epoch` must be the current royalty epoch (see `epoch_of`); it selects the Contributor and",
        "EpochTotals accounts that this submission counts toward."
      ],
      "discriminator": [
        20,
        46,
        227,
        3,
        131,
        99,
        65,
        77
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "proof"
          ]
        },
        {
          "name": "attestor",
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  115,
                  104,
                  105,
                  101,
                  108,
                  100,
                  95,
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              }
            ]
          }
        },
        {
          "name": "proof",
          "writable": true
        },
        {
          "name": "stats",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  101,
                  101,
                  100,
                  95,
                  115,
                  116,
                  97,
                  116,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "proof.feed",
                "account": "ownerProof"
              }
            ]
          }
        },
        {
          "name": "data",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  97,
                  116,
                  97
                ]
              },
              {
                "kind": "account",
                "path": "proof"
              },
              {
                "kind": "arg",
                "path": "period"
              }
            ]
          }
        },
        {
          "name": "contributor",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  116,
                  114,
                  105,
                  98,
                  117,
                  116,
                  111,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "proof.feed",
                "account": "ownerProof"
              },
              {
                "kind": "account",
                "path": "owner"
              },
              {
                "kind": "arg",
                "path": "epoch"
              }
            ]
          }
        },
        {
          "name": "epochTotals",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  101,
                  112,
                  111,
                  99,
                  104,
                  95,
                  116,
                  111,
                  116,
                  97,
                  108,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "proof.feed",
                "account": "ownerProof"
              },
              {
                "kind": "arg",
                "path": "epoch"
              }
            ]
          }
        },
        {
          "name": "opacity",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  111,
                  112,
                  97,
                  99,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "proof.feed",
                "account": "ownerProof"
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
          "name": "period",
          "type": "u32"
        },
        {
          "name": "valueCommitment",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "epoch",
          "type": "u32"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "contributor",
      "discriminator": [
        222,
        222,
        255,
        212,
        133,
        49,
        27,
        93
      ]
    },
    {
      "name": "dataPoint",
      "discriminator": [
        95,
        118,
        31,
        73,
        142,
        209,
        185,
        166
      ]
    },
    {
      "name": "epochTotals",
      "discriminator": [
        204,
        208,
        136,
        126,
        55,
        132,
        217,
        156
      ]
    },
    {
      "name": "feedStats",
      "discriminator": [
        26,
        187,
        54,
        236,
        198,
        97,
        181,
        65
      ]
    },
    {
      "name": "opacity",
      "discriminator": [
        211,
        173,
        196,
        88,
        20,
        71,
        49,
        112
      ]
    },
    {
      "name": "ownerProof",
      "discriminator": [
        34,
        124,
        1,
        230,
        35,
        211,
        49,
        139
      ]
    },
    {
      "name": "royaltyPool",
      "discriminator": [
        234,
        117,
        52,
        89,
        22,
        106,
        183,
        13
      ]
    },
    {
      "name": "shieldConfig",
      "discriminator": [
        175,
        98,
        60,
        165,
        122,
        233,
        252,
        231
      ]
    }
  ],
  "events": [
    {
      "name": "opacityUpdated",
      "discriminator": [
        85,
        38,
        38,
        243,
        44,
        134,
        224,
        126
      ]
    },
    {
      "name": "ownerProven",
      "discriminator": [
        174,
        245,
        24,
        77,
        6,
        116,
        244,
        16
      ]
    },
    {
      "name": "royaltyClaimed",
      "discriminator": [
        159,
        50,
        182,
        139,
        127,
        230,
        105,
        189
      ]
    },
    {
      "name": "royaltyFunded",
      "discriminator": [
        1,
        97,
        27,
        231,
        56,
        138,
        53,
        245
      ]
    },
    {
      "name": "shieldOpened",
      "discriminator": [
        1,
        125,
        207,
        238,
        237,
        24,
        175,
        20
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "unauthorized",
      "msg": "Unauthorized attestor"
    },
    {
      "code": 6001,
      "name": "badRange",
      "msg": "Bad range or ratio"
    },
    {
      "code": 6002,
      "name": "invalidFeed",
      "msg": "Opacity account does not belong to this feed"
    },
    {
      "code": 6003,
      "name": "overflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6004,
      "name": "wrongEpoch",
      "msg": "Epoch argument is not the current epoch"
    },
    {
      "code": 6005,
      "name": "epochNotClosed",
      "msg": "Epoch is not closed yet"
    },
    {
      "code": 6006,
      "name": "alreadyClaimed",
      "msg": "Royalties for this epoch were already claimed"
    },
    {
      "code": 6007,
      "name": "nothingToClaim",
      "msg": "Nothing to claim"
    },
    {
      "code": 6008,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6009,
      "name": "invalidTotals",
      "msg": "Epoch totals are inconsistent"
    }
  ],
  "types": [
    {
      "name": "contributor",
      "docs": [
        "One owner's submissions for one feed in one epoch, PDA [\"contributor\", feed, owner, epoch_le]."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "epoch",
            "type": "u32"
          },
          {
            "name": "count",
            "docs": [
              "Accepted submissions by this owner in this epoch."
            ],
            "type": "u32"
          },
          {
            "name": "claimed",
            "docs": [
              "Set once the owner has claimed this epoch's royalties."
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
      "name": "dataPoint",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "period",
            "type": "u32"
          },
          {
            "name": "valueCommitment",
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
      "name": "epochTotals",
      "docs": [
        "Per-feed, per-epoch totals, PDA [\"epoch_totals\", feed, epoch_le]."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "epoch",
            "type": "u32"
          },
          {
            "name": "totalSubmissions",
            "docs": [
              "Sum of all Contributor counts for this epoch."
            ],
            "type": "u32"
          },
          {
            "name": "funded",
            "docs": [
              "USDC funded during this epoch (fixed once the epoch closes)."
            ],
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
      "name": "feedStats",
      "docs": [
        "Per-tile counters → \"opacity score\" in the UI (more proven data = clearer tile)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "provenOwners",
            "type": "u32"
          },
          {
            "name": "dataPoints",
            "type": "u32"
          },
          {
            "name": "shieldsOpened",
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
      "name": "market",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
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
            "name": "params",
            "type": {
              "defined": {
                "name": "marketParams"
              }
            }
          },
          {
            "name": "lastFundingTs",
            "type": "i64"
          },
          {
            "name": "cumFunding",
            "docs": [
              "cumulative funding per unit notional, RATE (1e9) scale"
            ],
            "type": "i128"
          },
          {
            "name": "lastFundingRate",
            "type": "i64"
          },
          {
            "name": "oiLong",
            "type": "u64"
          },
          {
            "name": "oiShort",
            "type": "u64"
          },
          {
            "name": "unitsLong",
            "docs": [
              "Σ size/entry (PRICE_SCALE) per side → exact aggregate PnL"
            ],
            "type": "u128"
          },
          {
            "name": "unitsShort",
            "type": "u128"
          },
          {
            "name": "cumwLong",
            "docs": [
              "Σ size × cum_entry per side → exact aggregate funding owed"
            ],
            "type": "i128"
          },
          {
            "name": "cumwShort",
            "type": "i128"
          },
          {
            "name": "totalCollateral",
            "type": "u64"
          },
          {
            "name": "lpShares",
            "type": "u128"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "volObs",
            "docs": [
              "Ring buffer of the last VOL_WINDOW feed values (one per round). Index `vol_head` is next to write."
            ],
            "type": {
              "array": [
                "u64",
                30
              ]
            }
          },
          {
            "name": "volCount",
            "docs": [
              "Number of valid entries in `vol_obs`, saturating at VOL_WINDOW."
            ],
            "type": "u8"
          },
          {
            "name": "volHead",
            "docs": [
              "Next write index into `vol_obs`."
            ],
            "type": "u8"
          },
          {
            "name": "volLastRound",
            "docs": [
              "Feed round of the most recent entry, used to detect a round change."
            ],
            "type": "u64"
          },
          {
            "name": "leverageCap",
            "docs": [
              "Leverage cap last synced from blocks_shield's Opacity. Enforced cap = min(params.max_leverage, this).",
              "Starts at params.max_leverage. Only `sync_leverage_cap` writes it. Use `enforced_leverage_cap` to read."
            ],
            "type": "u8"
          },
          {
            "name": "feesAccrued",
            "docs": [
              "Taker fees collected since the last `route_royalties`. Routing takes ROYALTY_SHARE_BPS of this."
            ],
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "marketParams",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "kappaBps",
            "type": "u16"
          },
          {
            "name": "iotaBps",
            "type": "i32"
          },
          {
            "name": "gammaBps",
            "type": "u16"
          },
          {
            "name": "usdcRateBps",
            "type": "u32"
          },
          {
            "name": "skewPremiumBps",
            "type": "u16"
          },
          {
            "name": "maxLeverage",
            "type": "u8"
          },
          {
            "name": "oiCapSide",
            "type": "u64"
          },
          {
            "name": "fundingIntervalSecs",
            "type": "i64"
          },
          {
            "name": "insuranceShareBps",
            "docs": [
              "Share of every liquidation fee routed into the insurance fund, bps. Rest goes to the keeper."
            ],
            "type": "u16"
          },
          {
            "name": "volBaseBps",
            "docs": [
              "Maintenance margin at σ = 0, bps."
            ],
            "type": "u16"
          },
          {
            "name": "volK",
            "docs": [
              "Maintenance bps added per whole vol point (σ_annual_bps / 100)."
            ],
            "type": "u16"
          },
          {
            "name": "volMinBps",
            "docs": [
              "Floor for dynamic maintenance margin, bps."
            ],
            "type": "u16"
          },
          {
            "name": "volMaxBps",
            "docs": [
              "Ceiling for dynamic maintenance margin, bps. Must be ≤ 5000 so initial margin ≤ 100%."
            ],
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "opacity",
      "docs": [
        "Per-tile opacity state, PDA [\"opacity\", feed]. Score rule: see module docs."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "provenSubmissions",
            "docs": [
              "Accepted owner submissions for this tile (incremented by submit_data)."
            ],
            "type": "u32"
          },
          {
            "name": "scoreBps",
            "docs": [
              "0–10000, higher = more opaque (worse)."
            ],
            "type": "u16"
          },
          {
            "name": "leverageCap",
            "docs": [
              "Max leverage allowed on this tile (stored; not yet enforced on-chain)."
            ],
            "type": "u8"
          },
          {
            "name": "spreadBps",
            "docs": [
              "Advisory spread, score_bps / 100 (0–100 bps)."
            ],
            "type": "u16"
          },
          {
            "name": "lastUpdateTs",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "opacityUpdated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "provenSubmissions",
            "type": "u32"
          },
          {
            "name": "scoreBps",
            "type": "u16"
          },
          {
            "name": "leverageCap",
            "type": "u8"
          },
          {
            "name": "spreadBps",
            "type": "u16"
          }
        ]
      }
    },
    {
      "name": "ownerProof",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "commitment",
            "docs": [
              "sha256(value ‖ salt); the value itself is never on chain"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "lo",
            "type": "u64"
          },
          {
            "name": "hi",
            "type": "u64"
          },
          {
            "name": "kind",
            "docs": [
              "0 = home value, 1 = rent, 2 = restaurant revenue, 3 = short-stay revenue"
            ],
            "type": "u8"
          },
          {
            "name": "attestor",
            "type": "pubkey"
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "shieldNotional",
            "type": "u64"
          },
          {
            "name": "dataPoints",
            "type": "u32"
          }
        ]
      }
    },
    {
      "name": "ownerProven",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "lo",
            "type": "u64"
          },
          {
            "name": "hi",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "royaltyClaimed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "epoch",
            "type": "u32"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "royaltyFunded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "funder",
            "type": "pubkey"
          },
          {
            "name": "epoch",
            "type": "u32"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "totalFunded",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "royaltyPool",
      "docs": [
        "Per-feed royalty pool, PDA [\"royalty_pool\", feed]. Its vault is PDA [\"royalty_vault\", feed]."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "docs": [
              "USDC mint of the feed's perps market (vault mint)."
            ],
            "type": "pubkey"
          },
          {
            "name": "totalFunded",
            "type": "u64"
          },
          {
            "name": "totalClaimed",
            "type": "u64"
          },
          {
            "name": "epoch",
            "docs": [
              "Last epoch the pool was funded or claimed in."
            ],
            "type": "u32"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "shieldConfig",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "attestor",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "shieldOpened",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "notional",
            "type": "u64"
          },
          {
            "name": "collateral",
            "type": "u64"
          },
          {
            "name": "leverage",
            "type": "u8"
          }
        ]
      }
    }
  ]
};
