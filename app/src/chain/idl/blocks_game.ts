/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/blocks_game.json`.
 */
export type BlocksGame = {
  "address": "2QLzaaG5HztcaEN6a3VfeLt7hKq4mgE6USVqFdgoFiN6",
  "metadata": {
    "name": "blocksGame",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Created with Anchor"
  },
  "instructions": [
    {
      "name": "acceptDuel",
      "docs": [
        "B accepts by backing their own tile; the clock and both start values are snapshotted now."
      ],
      "discriminator": [
        80,
        52,
        90,
        135,
        172,
        221,
        175,
        102
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true,
          "relations": [
            "player"
          ]
        },
        {
          "name": "player",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  121,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "authority"
              }
            ]
          }
        },
        {
          "name": "duel",
          "writable": true
        },
        {
          "name": "feedA"
        },
        {
          "name": "feedB"
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  117,
                  101,
                  108,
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
                "path": "duel"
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
      "name": "cancelDuel",
      "docs": [
        "G3: creator can cancel an unaccepted duel and get the stake back."
      ],
      "discriminator": [
        83,
        124,
        224,
        237,
        235,
        44,
        38,
        57
      ],
      "accounts": [
        {
          "name": "authority",
          "signer": true
        },
        {
          "name": "duel",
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
                  100,
                  117,
                  101,
                  108,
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
                "path": "duel"
              }
            ]
          }
        },
        {
          "name": "aUsdc",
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
      "name": "createDuel",
      "discriminator": [
        49,
        28,
        93,
        11,
        75,
        242,
        69,
        165
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true,
          "relations": [
            "player"
          ]
        },
        {
          "name": "player",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  121,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "authority"
              }
            ]
          }
        },
        {
          "name": "feed"
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "duel",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  100,
                  117,
                  101,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "authority"
              },
              {
                "kind": "arg",
                "path": "nonce"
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
                  100,
                  117,
                  101,
                  108,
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
                "path": "duel"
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
          "name": "stake",
          "type": "u64"
        },
        {
          "name": "durationSecs",
          "type": "i64"
        }
      ]
    },
    {
      "name": "flagBot",
      "docs": [
        "Admin marks demo bots so the UI and leaderboards can exclude them."
      ],
      "discriminator": [
        171,
        41,
        167,
        2,
        148,
        163,
        24,
        229
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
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
          "name": "player",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "isBot",
          "type": "bool"
        }
      ]
    },
    {
      "name": "forecast",
      "discriminator": [
        184,
        213,
        206,
        249,
        235,
        30,
        158,
        0
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true,
          "relations": [
            "player"
          ]
        },
        {
          "name": "player",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  121,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "authority"
              }
            ]
          }
        },
        {
          "name": "market"
        },
        {
          "name": "feed",
          "relations": [
            "market"
          ]
        },
        {
          "name": "forecast",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  102,
                  111,
                  114,
                  101,
                  99,
                  97,
                  115,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "player"
              },
              {
                "kind": "account",
                "path": "market"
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
          "name": "pYesBps",
          "type": "u16"
        }
      ]
    },
    {
      "name": "guess",
      "discriminator": [
        150,
        196,
        62,
        128,
        129,
        236,
        114,
        40
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true,
          "relations": [
            "player"
          ]
        },
        {
          "name": "player",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  121,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "authority"
              }
            ]
          }
        },
        {
          "name": "feed"
        },
        {
          "name": "guess",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  103,
                  117,
                  101,
                  115,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "player"
              },
              {
                "kind": "account",
                "path": "feed"
              },
              {
                "kind": "arg",
                "path": "roundTarget"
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
          "name": "roundTarget",
          "type": "u64"
        },
        {
          "name": "value",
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
          "name": "worldAuthority",
          "type": "pubkey"
        },
        {
          "name": "season",
          "type": "u16"
        }
      ]
    },
    {
      "name": "register",
      "discriminator": [
        211,
        124,
        67,
        15,
        211,
        194,
        178,
        240
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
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
          "name": "player",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  108,
                  97,
                  121,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "authority"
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
          "name": "handle",
          "type": {
            "array": [
              "u8",
              16
            ]
          }
        }
      ]
    },
    {
      "name": "scoreForecast",
      "docs": [
        "Permissionless. Brier = (p − outcome)², stored ×1e8 (bps²). Lower is better."
      ],
      "discriminator": [
        119,
        184,
        129,
        203,
        92,
        142,
        99,
        160
      ],
      "accounts": [
        {
          "name": "authority",
          "docs": [
            "receives the forecast account's rent"
          ],
          "writable": true
        },
        {
          "name": "player",
          "writable": true,
          "relations": [
            "forecast"
          ]
        },
        {
          "name": "market",
          "relations": [
            "forecast"
          ]
        },
        {
          "name": "forecast",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "scoreGuess",
      "docs": [
        "Permissionless once the oracle reaches the round. XP = 200 at 0% error, 0 at ≥ 2% error."
      ],
      "discriminator": [
        128,
        201,
        186,
        7,
        169,
        15,
        80,
        29
      ],
      "accounts": [
        {
          "name": "authority",
          "writable": true
        },
        {
          "name": "player",
          "writable": true,
          "relations": [
            "guess"
          ]
        },
        {
          "name": "feed",
          "relations": [
            "guess"
          ]
        },
        {
          "name": "guess",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "setWorldId",
      "docs": [
        "Called by the backend after it verified a World ID proof with World's API.",
        "One nullifier per player; the nullifier PDA makes reuse across wallets impossible."
      ],
      "discriminator": [
        247,
        5,
        211,
        217,
        250,
        73,
        160,
        109
      ],
      "accounts": [
        {
          "name": "worldAuthority",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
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
          "name": "player",
          "writable": true
        },
        {
          "name": "nullifierLock",
          "docs": [
            "Exists once per nullifier → the same human can't verify a second wallet."
          ],
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  110,
                  117,
                  108,
                  108,
                  105,
                  102,
                  105,
                  101,
                  114
                ]
              },
              {
                "kind": "arg",
                "path": "nullifier"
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
          "name": "nullifier",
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
      "name": "settleDuel",
      "docs": [
        "Permissionless after the duel ends. Better % move wins the pot; exact tie refunds both."
      ],
      "discriminator": [
        148,
        90,
        251,
        130,
        217,
        144,
        190,
        239
      ],
      "accounts": [
        {
          "name": "duel",
          "writable": true
        },
        {
          "name": "feedA",
          "relations": [
            "duel"
          ]
        },
        {
          "name": "feedB",
          "relations": [
            "duel"
          ]
        },
        {
          "name": "playerA",
          "writable": true
        },
        {
          "name": "playerB",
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
                  100,
                  117,
                  101,
                  108,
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
                "path": "duel"
              }
            ]
          }
        },
        {
          "name": "aUsdc",
          "writable": true
        },
        {
          "name": "bUsdc",
          "writable": true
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
      "name": "config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    },
    {
      "name": "duel",
      "discriminator": [
        126,
        229,
        210,
        60,
        177,
        135,
        124,
        224
      ]
    },
    {
      "name": "forecast",
      "discriminator": [
        249,
        253,
        125,
        195,
        175,
        165,
        123,
        36
      ]
    },
    {
      "name": "guess",
      "discriminator": [
        199,
        136,
        162,
        22,
        201,
        176,
        249,
        195
      ]
    },
    {
      "name": "nullifierLock",
      "discriminator": [
        64,
        82,
        110,
        116,
        60,
        77,
        142,
        186
      ]
    },
    {
      "name": "player",
      "discriminator": [
        205,
        222,
        112,
        7,
        165,
        155,
        206,
        218
      ]
    }
  ],
  "events": [
    {
      "name": "duelSettled",
      "discriminator": [
        254,
        160,
        50,
        193,
        155,
        112,
        122,
        64
      ]
    },
    {
      "name": "forecastScored",
      "discriminator": [
        175,
        3,
        153,
        75,
        236,
        220,
        102,
        163
      ]
    },
    {
      "name": "guessScored",
      "discriminator": [
        171,
        151,
        69,
        28,
        82,
        148,
        55,
        41
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "unauthorized",
      "msg": "Unauthorized"
    },
    {
      "code": 6001,
      "name": "alreadyVerified",
      "msg": "Already World ID verified"
    },
    {
      "code": 6002,
      "name": "badParams",
      "msg": "Bad parameters"
    },
    {
      "code": 6003,
      "name": "closed",
      "msg": "Closed"
    },
    {
      "code": 6004,
      "name": "notReady",
      "msg": "Not ready yet"
    }
  ],
  "types": [
    {
      "name": "config",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "worldAuthority",
            "type": "pubkey"
          },
          {
            "name": "season",
            "type": "u16"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "duel",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "a",
            "type": "pubkey"
          },
          {
            "name": "aWallet",
            "type": "pubkey"
          },
          {
            "name": "b",
            "type": "pubkey"
          },
          {
            "name": "bWallet",
            "type": "pubkey"
          },
          {
            "name": "feedA",
            "type": "pubkey"
          },
          {
            "name": "feedB",
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "stake",
            "type": "u64"
          },
          {
            "name": "startA",
            "type": "u64"
          },
          {
            "name": "startB",
            "type": "u64"
          },
          {
            "name": "startTs",
            "type": "i64"
          },
          {
            "name": "durationSecs",
            "type": "i64"
          },
          {
            "name": "nonce",
            "type": "u64"
          },
          {
            "name": "settled",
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
      "name": "duelSettled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "duel",
            "type": "pubkey"
          },
          {
            "name": "moveAPpm",
            "type": "i64"
          },
          {
            "name": "moveBPpm",
            "type": "i64"
          },
          {
            "name": "winner",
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
          }
        ]
      }
    },
    {
      "name": "forecast",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "player",
            "type": "pubkey"
          },
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "pYesBps",
            "type": "u16"
          },
          {
            "name": "madeAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "forecastScored",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "player",
            "type": "pubkey"
          },
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "brier",
            "type": "u64"
          },
          {
            "name": "xp",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "guess",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "player",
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
            "name": "value",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "guessScored",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "player",
            "type": "pubkey"
          },
          {
            "name": "feed",
            "type": "pubkey"
          },
          {
            "name": "guess",
            "type": "u64"
          },
          {
            "name": "actual",
            "type": "u64"
          },
          {
            "name": "errBps",
            "type": "u64"
          },
          {
            "name": "xp",
            "type": "u64"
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
      "name": "nullifierLock",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "player",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "player",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "handle",
            "type": {
              "array": [
                "u8",
                16
              ]
            }
          },
          {
            "name": "season",
            "type": "u16"
          },
          {
            "name": "worldNullifier",
            "type": {
              "option": {
                "array": [
                  "u8",
                  32
                ]
              }
            }
          },
          {
            "name": "isBot",
            "type": "bool"
          },
          {
            "name": "xp",
            "type": "u64"
          },
          {
            "name": "streak",
            "type": "u32"
          },
          {
            "name": "lastActiveDay",
            "type": "i64"
          },
          {
            "name": "brierSum",
            "docs": [
              "Σ Brier ×1e8; average = brier_sum / n_forecasts"
            ],
            "type": "u64"
          },
          {
            "name": "nForecasts",
            "type": "u32"
          },
          {
            "name": "guesses",
            "type": "u32"
          },
          {
            "name": "duelWins",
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
          }
        ]
      }
    }
  ]
};
