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
        "A proven owner adds one attested data point (e.g. monthly rent) for this tile."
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
        }
      ]
    }
  ],
  "accounts": [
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
    }
  ],
  "types": [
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
