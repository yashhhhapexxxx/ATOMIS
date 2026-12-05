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
      "name": "finalize",
      "docs": [
        "Anyone can finalize once `threshold` reveals exist.",
        "Pass the round's Submission accounts as remaining_accounts."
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
        }
      ]
    },
    {
      "name": "reveal",
      "docs": [
        "Phase 2: reveal. Must be at least one slot after the commit."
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
      "name": "unpause",
      "docs": [
        "Admin unpauses after checking a large move is genuine."
      ],
      "discriminator": [
        169,
        144,
        4,
        38,
        10,
        141,
        188,
        255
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
      "args": [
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
    }
  ],
  "types": [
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
          }
        ]
      }
    }
  ]
};
