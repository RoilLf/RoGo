const express = require("express");
const cors = require("cors");

const app = express();

const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve index.html from the same directory
app.use(express.static(__dirname));

const ROBLOX = "https://www.roblox.com";
const GAMES = "https://games.roblox.com";
const USERS = "https://users.roblox.com";
const THUMBS = "https://thumbnails.roblox.com";

/*
=========================================================
  Small Roblox API helper
=========================================================
*/

async function robloxFetch(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "NovaPlay/1.0"
    }
  });

  if (!response.ok) {
    throw new Error(
      `Roblox API returned ${response.status}`
    );
  }

  return response.json();
}


/*
=========================================================
  GAME THUMBNAILS
=========================================================
*/

async function getGameThumbnails(placeIds) {

  if (!placeIds.length) {
    return {};
  }

  const uniqueIds = [
    ...new Set(
      placeIds
        .map(String)
        .filter(Boolean)
    )
  ];

  const url =
    `${THUMBS}/v1/places/gameicons` +
    `?placeIds=${encodeURIComponent(uniqueIds.join(","))}` +
    `&returnPolicy=PlaceHolder` +
    `&size=512x512` +
    `&format=Png` +
    `&isCircular=false`;

  try {

    const data = await robloxFetch(url);

    const result = {};

    for (const item of data.data || []) {
      result[String(item.targetId)] =
        item.imageUrl || null;
    }

    return result;

  } catch (error) {

    console.error(
      "Thumbnail error:",
      error.message
    );

    return {};
  }
}


/*
=========================================================
  GAME SEARCH
=========================================================
*/

async function searchGames(keyword = "") {

  /*
    Roblox's public game-search endpoints can change.
    This endpoint currently provides searchable experiences.
  */

  const url =
    `${GAMES}/v1/games/list` +
    `?model.keyword=${encodeURIComponent(keyword)}` +
    `&model.maxRows=30`;

  const data =
    await robloxFetch(url);

  let rawGames = [];

  if (Array.isArray(data.games)) {
    rawGames = data.games;
  } else if (Array.isArray(data)) {
    rawGames = data;
  } else if (Array.isArray(data.data)) {
    rawGames = data.data;
  }

  /*
    Get place IDs first so we can request thumbnails
    in one batch.
  */

  const placeIds =
    rawGames
      .map(game =>
        game.placeId ??
        game.rootPlaceId ??
        game.id
      )
      .filter(Boolean);

  const thumbnails =
    await getGameThumbnails(
      placeIds
    );

  return rawGames.map(game => {

    const placeId =
      game.placeId ??
      game.rootPlaceId ??
      game.id;

    return {
      id:
        game.id ??
        placeId,

      placeId,

      universeId:
        game.universeId ??
        null,

      name:
        game.name ??
        game.title ??
        "Unknown Experience",

      description:
        game.description ??
        "",

      creator: {
        id:
          game.creator?.id ??
          game.creatorId ??
          null,

        name:
          game.creator?.name ??
          game.creatorName ??
          "Unknown"
      },

      playing:
        game.playing ??
        game.playerCount ??
        0,

      visits:
        game.visits ??
        game.visitsCount ??
        0,

      maxPlayers:
        game.maxPlayers ??
        0,

      thumbnail:
        thumbnails[String(placeId)] ??
        null,

      url:
        `${ROBLOX}/games/${placeId}`

    };

  });

}


/*
=========================================================
  DEFAULT / TRENDING GAMES
=========================================================
*/

async function getTrendingGames() {

  /*
    Search with a blank keyword first.
    If Roblox returns no results, try several
    popular keywords.
  */

  try {

    const games =
      await searchGames("");

    if (games.length) {
      return games;
    }

  } catch (error) {

    console.error(
      "Default game search failed:",
      error.message
    );

  }

  const keywords = [
    "roleplay",
    "obby",
    "simulator",
    "tycoon"
  ];

  for (const keyword of keywords) {

    try {

      const games =
        await searchGames(
          keyword
        );

      if (games.length) {
        return games;
      }

    } catch {}

  }

  return [];

}


/*
=========================================================
  GET GAMES
=========================================================
*/

app.get(
  "/api/games",
  async (req, res) => {

    try {

      const query =
        String(
          req.query.q || ""
        ).trim();

      let games;

      if (query) {

        games =
          await searchGames(
            query
          );

      } else {

        games =
          await getTrendingGames();

      }

      res.json({
        success: true,
        count: games.length,
        games
      });

    } catch (error) {

      console.error(
        "/api/games:",
        error
      );

      res.status(500).json({
        success: false,
        error:
          "Unable to load Roblox experiences.",
        games: []
      });

    }

  }
);


/*
=========================================================
  USER SEARCH
=========================================================
*/

app.get(
  "/api/users/search",
  async (req, res) => {

    try {

      const keyword =
        String(
          req.query.q || ""
        ).trim();

      if (!keyword) {

        return res.status(400).json({
          success: false,
          error:
            "Username is required.",
          players: []
        });

      }

      const url =
        `${USERS}/v1/users/search` +
        `?keyword=${encodeURIComponent(keyword)}` +
        `&limit=20`;

      const data =
        await robloxFetch(url);

      const users =
        data.data || [];

      /*
        Get avatars for every returned user.
      */

      const ids =
        users
          .map(user => user.id)
          .filter(Boolean);

      let avatarMap = {};

      if (ids.length) {

        try {

          const avatarUrl =
            `${THUMBS}/v1/users/avatar-headshot` +
            `?userIds=${encodeURIComponent(ids.join(","))}` +
            `&size=150x150` +
            `&format=Png` +
            `&isCircular=false`;

          const avatarData =
            await robloxFetch(
              avatarUrl
            );

          for (
            const avatar
            of avatarData.data || []
          ) {

            avatarMap[
              String(
                avatar.targetId
              )
            ] =
              avatar.imageUrl;

          }

        } catch (avatarError) {

          console.error(
            "Avatar error:",
            avatarError.message
          );

        }

      }

      const players =
        users.map(user => ({

          id:
            user.id,

          name:
            user.name,

          displayName:
            user.displayName ||
            user.name,

          avatar:
            avatarMap[
              String(user.id)
            ] || null,

          hasVerifiedBadge:
            Boolean(
              user.hasVerifiedBadge
            )

        }));

      res.json({
        success: true,
        count: players.length,
        players
      });

    } catch (error) {

      console.error(
        "/api/users/search:",
        error
      );

      res.status(500).json({
        success: false,
        error:
          "Unable to search Roblox users.",
        players: []
      });

    }

  }
);


/*
=========================================================
  SINGLE USER
=========================================================
*/

app.get(
  "/api/users/:id",
  async (req, res) => {

    try {

      const id =
        encodeURIComponent(
          req.params.id
        );

      const user =
        await robloxFetch(
          `${USERS}/v1/users/${id}`
        );

      let avatar = null;

      try {

        const avatarData =
          await robloxFetch(
            `${THUMBS}/v1/users/avatar-headshot` +
            `?userIds=${id}` +
            `&size=420x420` +
            `&format=Png` +
            `&isCircular=false`
          );

        avatar =
          avatarData.data?.[0]
            ?.imageUrl || null;

      } catch {}

      res.json({
        success: true,

        player: {
          id: user.id,
          name: user.name,
          displayName:
            user.displayName,
          description:
            user.description || "",
          created:
            user.created || null,
          avatar,
          hasVerifiedBadge:
            Boolean(
              user.hasVerifiedBadge
            )
        }

      });

    } catch (error) {

      console.error(
        "/api/users/:id:",
        error
      );

      res.status(404).json({
        success: false,
        error:
          "Roblox user not found."
      });

    }

  }
);


/*
=========================================================
  HEALTH CHECK
=========================================================
*/

app.get(
  "/api/health",
  (req, res) => {

    res.json({
      online: true,
      name: "NovaPlay API",
      time:
        new Date().toISOString()
    });

  }
);


/*
=========================================================
  FALLBACK
=========================================================
*/

app.get(
  "*",
  (req, res) => {

    res.sendFile(
      require("path").join(
        __dirname,
        "index.html"
      )
    );

  }
);


/*
=========================================================
  START SERVER
=========================================================
*/

app.listen(
  PORT,
  "0.0.0.0",
  () => {

    console.log("");
    console.log(
      "================================"
    );
    console.log(
      "        NovaPlay Server"
    );
    console.log(
      "================================"
    );
    console.log(
      `Local: http://localhost:${PORT}`
    );
    console.log(
      `API:   http://localhost:${PORT}/api/health`
    );
    console.log(
      "================================"
    );
    console.log("");

  }
);
