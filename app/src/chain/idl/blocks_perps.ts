/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/blocks_perps.json`.
 */
export type BlocksPerps = {
  "address": "CeCXAMhvKfZy7wnc5A3spUSvbwPko7p5Hmy2dur9SxZA",
  "metadata": {
    "name": "blocksPerps",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Created with Anchor"
  },
  "instructions": [
    {
      "name": "closePosition",
      "discriminator": [
        123,
        134,
        81,
        0,
        49,
        68,
        98,
        98
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "market",
          "writable": true,
          "relations": [
            "position"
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
          "name": "position",
          "writable": true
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
      "name": "closePositionPrivate",
      "docs": [
        "Private close: the owner reveals (size, entry, salt). The program checks the commitment and that",
        "the revealed size rounds up to the stored bucket, then settles with the exact size and entry.",
        "A wrong reveal fails with `CommitMismatch`, so entry cannot be altered after open."
      ],
      "discriminator": [
        18,
        166,
        88,
        237,
        218,
        13,
        238,
        242
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "market",
          "writable": true,
          "relations": [
            "position"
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
          "name": "position",
          "writable": true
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
          "name": "size",
          "type": "u64"
        },
        {
          "name": "entry",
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
      "name": "crankFunding",
      "docs": [
        "Permissionless: applies all whole funding periods since the last crank."
      ],
      "discriminator": [
        83,
        30,
        120,
        80,
        177,
        60,
        27,
        119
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
      "name": "depositLp",
      "discriminator": [
        83,
        107,
        16,
        26,
        26,
        20,
        130,
        56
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
          "name": "lp",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112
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
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "fundInsurance",
      "docs": [
        "Permissionless top-up of the insurance fund (admin funding, donations, etc.)."
      ],
      "discriminator": [
        58,
        216,
        37,
        162,
        201,
        50,
        20,
        66
      ],
      "accounts": [
        {
          "name": "funder",
          "signer": true
        },
        {
          "name": "market",
          "relations": [
            "insurance"
          ]
        },
        {
          "name": "insurance",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  115,
                  117,
                  114,
                  97,
                  110,
                  99,
                  101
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
          "name": "insuranceVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  115,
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
          "name": "funderUsdc",
          "writable": true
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
      "name": "initInsurance",
      "docs": [
        "Admin creates the insurance fund (state PDA + USDC token account owned by the market PDA)."
      ],
      "discriminator": [
        222,
        13,
        219,
        154,
        154,
        102,
        38,
        25
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "market"
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "insurance",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  115,
                  117,
                  114,
                  97,
                  110,
                  99,
                  101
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
          "name": "insuranceVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  115,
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
      "name": "initMarket",
      "discriminator": [
        33,
        253,
        15,
        116,
        89,
        25,
        127,
        236
      ],
      "accounts": [
        {
          "name": "admin",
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
                  109,
                  97,
                  114,
                  107,
                  101,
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
              },
              {
                "kind": "account",
                "path": "market"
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
          "name": "params",
          "type": {
            "defined": {
              "name": "marketParams"
            }
          }
        }
      ]
    },
    {
      "name": "initRoyaltyOut",
      "docs": [
        "Owner reclaims the rent of a fully liquidated (size 0) position account.",
        "Private positions have size 0 by design, so the size_bucket check also has to pass: an open",
        "private position cannot be reaped (that would drop its collateral from the aggregates).",
        "Creates the perps-owned USDC account that carries royalty funds to blocks_shield."
      ],
      "discriminator": [
        214,
        0,
        124,
        244,
        234,
        17,
        129,
        204
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "market"
        },
        {
          "name": "usdcMint",
          "relations": [
            "market"
          ]
        },
        {
          "name": "royaltyFunder",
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
                  102,
                  117,
                  110,
                  100,
                  101,
                  114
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
          "name": "royaltyOut",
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
                  111,
                  117,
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
      "name": "liquidate",
      "docs": [
        "Permissionless partial liquidation."
      ],
      "discriminator": [
        223,
        179,
        226,
        125,
        48,
        46,
        39,
        74
      ],
      "accounts": [
        {
          "name": "keeper",
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "relations": [
            "position",
            "insurance"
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
          "name": "position",
          "writable": true
        },
        {
          "name": "keeperUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "insurance",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  115,
                  117,
                  114,
                  97,
                  110,
                  99,
                  101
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
          "name": "insuranceVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  115,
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
        }
      ],
      "args": []
    },
    {
      "name": "liquidatePrivate",
      "docs": [
        "Permissionless liquidation of a PRIVATE position. Full close only (no partial steps: the",
        "exact size needed for a partial step is hidden). Equity uses bucket accounting, the same units",
        "as the aggregates, so the keeper never needs the revealed size or entry."
      ],
      "discriminator": [
        187,
        231,
        155,
        35,
        199,
        62,
        220,
        18
      ],
      "accounts": [
        {
          "name": "keeper",
          "signer": true
        },
        {
          "name": "market",
          "writable": true,
          "relations": [
            "position",
            "insurance"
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
          "name": "position",
          "writable": true
        },
        {
          "name": "keeperUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "insurance",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  115,
                  117,
                  114,
                  97,
                  110,
                  99,
                  101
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
          "name": "insuranceVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  105,
                  110,
                  115,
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
        }
      ],
      "args": []
    },
    {
      "name": "openPosition",
      "discriminator": [
        135,
        128,
        47,
        77,
        15,
        152,
        240,
        49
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
          "name": "position",
          "writable": true
        },
        {
          "name": "ownerUsdc",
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
          "name": "isLong",
          "type": "bool"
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
    },
    {
      "name": "openPositionPrivate",
      "docs": [
        "Private position: size and entry are NOT stored; the position keeps only",
        "`commit = sha256(size || entry || salt || owner)`, its collateral, its side and a public",
        "size bucket. Aggregate OI and the side/LP caps use the bucket (size rounded UP to 1000 USDC).",
        "",
        "Why this is weaker than it sounds, so nobody relies on more than it gives:",
        "- Size is `collateral × leverage`, and both are public instruction arguments. The transaction",
        "log already shows the size. The commitment only hides it from anyone reading account state.",
        "- The entry price is computed on-chain from public OI, so it is also recomputable by anyone.",
        "- `salt` is passed in the clear (the program must hash it at open to bind the commitment to the",
        "on-chain entry, so the trader cannot later claim a different entry). Anyone can recompute the",
        "commitment from public data. The salt therefore adds no secrecy in this design.",
        "- The public size bucket is a public aggregate that bounds the true size from above.",
        "- Liquidation of a private position uses bucket-based equity (same units as the aggregates),",
        "so keepers can liquidate without learning the exact size. Bucket equity is conservative",
        "(bucket ≥ size). On close the trader's exact payout is paid, so LP NAV carries a small",
        "estimation error of at most (bucket − size) × price move per private position until it closes.",
        "- The arguments `collateral` and `leverage` are public, so the opened position's notional",
        "is never hidden from the chain itself.",
        "",
        "Instruction takes the salt as a plain argument (not `commit_hash`) because the program binds",
        "the commitment to the entry it computes on-chain; the trader cannot know that entry reliably",
        "before submitting."
      ],
      "discriminator": [
        205,
        215,
        250,
        156,
        63,
        136,
        153,
        210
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
          "name": "position",
          "writable": true
        },
        {
          "name": "ownerUsdc",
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
          "name": "salt",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "isLong",
          "type": "bool"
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
    },
    {
      "name": "reapPosition",
      "discriminator": [
        217,
        96,
        29,
        49,
        77,
        73,
        132,
        226
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "position",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "routeRoyalties",
      "docs": [
        "Permissionless: routes ROYALTY_SHARE_BPS of the accrued taker fees into the shield's royalty",
        "pool for the current epoch. The share moves out of the LP vault, so LP NAV drops by the same",
        "amount. Accrued fees are reset to zero after routing."
      ],
      "discriminator": [
        27,
        202,
        155,
        184,
        147,
        128,
        245,
        231
      ],
      "accounts": [
        {
          "name": "payer",
          "docs": [
            "Pays the rent top-up for the funder PDA. Anyone may route."
          ],
          "writable": true,
          "signer": true
        },
        {
          "name": "market",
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
              },
              {
                "kind": "account",
                "path": "market"
              }
            ]
          },
          "relations": [
            "market"
          ]
        },
        {
          "name": "royaltyFunder",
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
                  102,
                  117,
                  110,
                  100,
                  101,
                  114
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
          "name": "royaltyOut",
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
                  111,
                  117,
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
          "name": "feed",
          "docs": [
            "Must equal market.feed (checked in the handler); typed so the LP reserve check can mark to it."
          ]
        },
        {
          "name": "pool",
          "writable": true
        },
        {
          "name": "royaltyVault",
          "writable": true
        },
        {
          "name": "epochTotals",
          "writable": true
        },
        {
          "name": "shieldProgram",
          "address": "2cvz6moMvi3si5mkQ8TfD4hQHaJiBduL7kc9WLXVkeLu"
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
      "name": "setAdmin",
      "docs": [
        "Hand this market's admin to a new key, normally a Squads v4 vault PDA. See keepers/src/handover.ts."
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
          "signer": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "market",
          "writable": true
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
      "name": "setParams",
      "discriminator": [
        27,
        234,
        178,
        52,
        147,
        2,
        187,
        141
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "market"
          ]
        },
        {
          "name": "market",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "marketParams"
            }
          }
        }
      ]
    },
    {
      "name": "syncLeverageCap",
      "docs": [
        "Permissionless: copies the tile's on-chain opacity cap from blocks_shield into the market.",
        "The enforced cap is min(params.max_leverage, opacity.leverage_cap), so it can only tighten.",
        "The cap is only as fresh as the last call: anyone must call this after blocks_shield changes",
        "the Opacity account. Until then the old cap stays in force, including a looser one."
      ],
      "discriminator": [
        221,
        73,
        108,
        186,
        244,
        126,
        63,
        209
      ],
      "accounts": [
        {
          "name": "keeper",
          "docs": [
            "Permissionless caller. Signs the tx only; no authority is needed."
          ],
          "signer": true
        },
        {
          "name": "market",
          "writable": true
        },
        {
          "name": "opacity",
          "docs": [
            "the PDA for [\"opacity\", market.feed], the discriminator matches, and the stored feed equals the market feed."
          ]
        }
      ],
      "args": []
    },
    {
      "name": "withdrawLp",
      "discriminator": [
        225,
        221,
        45,
        211,
        49,
        60,
        51,
        163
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
          "name": "lp",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  112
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
          "name": "shares",
          "type": "u128"
        }
      ]
    }
  ],
  "accounts": [
    {
      "name": "insuranceFund",
      "discriminator": [
        43,
        134,
        170,
        87,
        102,
        16,
        142,
        147
      ]
    },
    {
      "name": "lpPosition",
      "discriminator": [
        105,
        241,
        37,
        200,
        224,
        2,
        252,
        90
      ]
    },
    {
      "name": "market",
      "discriminator": [
        219,
        190,
        213,
        55,
        0,
        227,
        198,
        154
      ]
    },
    {
      "name": "position",
      "discriminator": [
        170,
        188,
        143,
        228,
        122,
        64,
        247,
        208
      ]
    }
  ],
  "events": [
    {
      "name": "fundingApplied",
      "discriminator": [
        194,
        179,
        74,
        74,
        126,
        67,
        154,
        104
      ]
    },
    {
      "name": "insuranceFunded",
      "discriminator": [
        158,
        72,
        23,
        80,
        138,
        56,
        33,
        206
      ]
    },
    {
      "name": "leverageCapSynced",
      "discriminator": [
        206,
        218,
        93,
        125,
        188,
        125,
        3,
        160
      ]
    },
    {
      "name": "liquidated",
      "discriminator": [
        231,
        57,
        55,
        75,
        0,
        170,
        246,
        68
      ]
    },
    {
      "name": "positionClosed",
      "discriminator": [
        157,
        163,
        227,
        228,
        13,
        97,
        138,
        121
      ]
    },
    {
      "name": "positionOpened",
      "discriminator": [
        237,
        175,
        243,
        230,
        147,
        117,
        101,
        121
      ]
    },
    {
      "name": "privateLiquidated",
      "discriminator": [
        164,
        221,
        57,
        50,
        117,
        42,
        167,
        40
      ]
    },
    {
      "name": "privatePositionClosed",
      "discriminator": [
        193,
        195,
        11,
        211,
        105,
        235,
        119,
        116
      ]
    },
    {
      "name": "privatePositionOpened",
      "discriminator": [
        39,
        205,
        13,
        91,
        230,
        245,
        116,
        237
      ]
    },
    {
      "name": "royaltiesRouted",
      "discriminator": [
        42,
        227,
        80,
        184,
        102,
        136,
        225,
        63
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "badParams",
      "msg": "Bad market params"
    },
    {
      "code": 6001,
      "name": "zeroAmount",
      "msg": "Amount too small"
    },
    {
      "code": 6002,
      "name": "feedUnusable",
      "msg": "Oracle feed is paused or stale"
    },
    {
      "code": 6003,
      "name": "leverage",
      "msg": "Leverage out of range"
    },
    {
      "code": 6004,
      "name": "sideCapReached",
      "msg": "This side is full — take the other side and earn the contrarian bonus"
    },
    {
      "code": 6005,
      "name": "overflow",
      "msg": "Arithmetic overflow"
    },
    {
      "code": 6006,
      "name": "tooEarly",
      "msg": "Funding period not elapsed"
    },
    {
      "code": 6007,
      "name": "healthy",
      "msg": "Position is healthy"
    },
    {
      "code": 6008,
      "name": "empty",
      "msg": "Position is empty"
    },
    {
      "code": 6009,
      "name": "notEmpty",
      "msg": "Position not empty"
    },
    {
      "code": 6010,
      "name": "lpLocked",
      "msg": "LP funds are reserved for open interest"
    },
    {
      "code": 6011,
      "name": "vaultInsolvent",
      "msg": "Vault insolvent"
    },
    {
      "code": 6012,
      "name": "lpCapacity",
      "msg": "Not enough LP capital for more open interest"
    },
    {
      "code": 6013,
      "name": "lpCooldown",
      "msg": "LP deposits are locked for 7 days"
    },
    {
      "code": 6014,
      "name": "commitMismatch",
      "msg": "Revealed size/entry/salt do not match the position commitment"
    },
    {
      "code": 6015,
      "name": "leverageCapExceeded",
      "msg": "Leverage above the tile's opacity cap"
    },
    {
      "code": 6016,
      "name": "badOpacity",
      "msg": "Opacity account is not the blocks_shield PDA for this market's feed"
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
      "name": "fundingApplied",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "rate",
            "type": "i64"
          },
          {
            "name": "periods",
            "type": "u32"
          },
          {
            "name": "mark",
            "type": "u64"
          },
          {
            "name": "index",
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
      "name": "insuranceFund",
      "docs": [
        "Per-market insurance fund. Its tokens sit in a separate USDC token account (`token_account`),",
        "owned by the market PDA, so they are not counted in LP NAV."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "tokenAccount",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "deposited",
            "docs": [
              "Total USDC routed in (liquidation cuts and direct deposits)."
            ],
            "type": "u64"
          },
          {
            "name": "covered",
            "docs": [
              "Total bad debt paid out of the fund."
            ],
            "type": "u64"
          },
          {
            "name": "badDebt",
            "docs": [
              "Cumulative bad debt the fund could NOT cover (absorbed by LP NAV)."
            ],
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "insuranceFunded",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "funder",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "balance",
            "type": "u64"
          },
          {
            "name": "badDebt",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "leverageCapSynced",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
            "type": "pubkey"
          },
          {
            "name": "opacityCap",
            "type": "u8"
          },
          {
            "name": "leverageCap",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "liquidated",
      "docs": [
        "Fields appended in v2: maintenance used, insurance routing, bad debt, and the resulting fund balance."
      ],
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
            "name": "closed",
            "type": "u64"
          },
          {
            "name": "full",
            "type": "bool"
          },
          {
            "name": "keeperFee",
            "type": "u64"
          },
          {
            "name": "maintBps",
            "type": "u64"
          },
          {
            "name": "insuranceCut",
            "type": "u64"
          },
          {
            "name": "shortfall",
            "type": "u64"
          },
          {
            "name": "covered",
            "type": "u64"
          },
          {
            "name": "badDebt",
            "type": "u64"
          },
          {
            "name": "insuranceBalance",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "lpPosition",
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
            "name": "shares",
            "type": "u128"
          },
          {
            "name": "lastDepositTs",
            "type": "i64"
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
      "name": "position",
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
            "name": "isLong",
            "type": "bool"
          },
          {
            "name": "size",
            "docs": [
              "Exact notional. Always 0 for private positions (hidden in `commit`)."
            ],
            "type": "u64"
          },
          {
            "name": "entry",
            "docs": [
              "Entry price. Always 0 for private positions (hidden in `commit`)."
            ],
            "type": "u64"
          },
          {
            "name": "collateral",
            "type": "u64"
          },
          {
            "name": "cumEntry",
            "type": "i128"
          },
          {
            "name": "openedAt",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "isPrivate",
            "type": "bool"
          },
          {
            "name": "commit",
            "docs": [
              "sha256(size || entry || salt || owner), set at open for private positions."
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "sizeBucket",
            "docs": [
              "Public notional bucket (size rounded up to 1000 USDC). Used for OI and the caps. 0 when closed."
            ],
            "type": "u64"
          },
          {
            "name": "units",
            "docs": [
              "Σ-units contribution of this private position (bucket × PRICE_SCALE / entry). 0 when closed."
            ],
            "type": "u128"
          }
        ]
      }
    },
    {
      "name": "positionClosed",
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
            "name": "mark",
            "type": "u64"
          },
          {
            "name": "pnl",
            "type": "i64"
          },
          {
            "name": "funding",
            "type": "i64"
          },
          {
            "name": "payout",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "positionOpened",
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
            "name": "isLong",
            "type": "bool"
          },
          {
            "name": "size",
            "type": "u64"
          },
          {
            "name": "entry",
            "type": "u64"
          },
          {
            "name": "collateral",
            "type": "u64"
          },
          {
            "name": "fee",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "privateLiquidated",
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
            "name": "keeperFee",
            "type": "u64"
          },
          {
            "name": "maintBps",
            "type": "u64"
          },
          {
            "name": "insuranceCut",
            "type": "u64"
          },
          {
            "name": "shortfall",
            "type": "u64"
          },
          {
            "name": "covered",
            "type": "u64"
          },
          {
            "name": "badDebt",
            "type": "u64"
          },
          {
            "name": "insuranceBalance",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "privatePositionClosed",
      "docs": [
        "Private close: only the payout, so the trade's pnl and funding stay off the log."
      ],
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
            "name": "payout",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "privatePositionOpened",
      "docs": [
        "Private open: no size or entry, only the public side, collateral and fee."
      ],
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
            "name": "isLong",
            "type": "bool"
          },
          {
            "name": "collateral",
            "type": "u64"
          },
          {
            "name": "fee",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "royaltiesRouted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "market",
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
    }
  ]
};
