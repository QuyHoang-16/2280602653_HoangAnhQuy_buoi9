var express = require("express");
var router = express.Router();
let mongoose = require("mongoose");
let { CheckLogin } = require("../utils/authHandler");
let messageModel = require("../schemas/messages");
let { uploadAny } = require("../utils/uploadHandler");

function maybeUploadFile(req, res, next) {
  if (req.is("multipart/form-data")) {
    return uploadAny.single("file")(req, res, next);
  }
  return next();
}

router.get("/:userID", CheckLogin, async function (req, res, next) {
  try {
    let currentUserId = req.user._id;
    let otherUserId = req.params.userID;

    if (!mongoose.isValidObjectId(otherUserId)) {
      res.status(400).send({ message: "userID khong hop le" });
      return;
    }

    let messages = await messageModel
      .find({
        $or: [
          { from: currentUserId, to: otherUserId },
          { from: otherUserId, to: currentUserId }
        ]
      })
      .sort({ createdAt: 1 });

    res.send(messages);
  } catch (error) {
    res.status(500).send({ message: error.message });
  }
});

router.post("/", CheckLogin, maybeUploadFile, async function (req, res, next) {
  try {
    let from = req.user._id;
    let to = req.body.to;

    if (!to || !mongoose.isValidObjectId(to)) {
      res.status(400).send({ message: "to khong hop le" });
      return;
    }

    let messageContent;
    if (req.file) {
      messageContent = {
        type: "file",
        text: String(req.file.path).replace(/\\/g, "/")
      };
    } else {
      let raw = req.body.messageContent;
      let parsed = raw;
      if (typeof raw === "string") {
        try {
          parsed = JSON.parse(raw);
        } catch (error) {
          parsed = raw;
        }
      }

      let text =
        parsed && typeof parsed === "object" ? parsed.text : req.body.text;

      if (!text || String(text).trim().length === 0) {
        res.status(400).send({ message: "noi dung tin nhan khong duoc rong" });
        return;
      }

      messageContent = {
        type: "text",
        text: String(text)
      };
    }

    let newMessage = new messageModel({
      from,
      to,
      messageContent
    });
    await newMessage.save();
    res.send(newMessage);
  } catch (error) {
    res.status(500).send({ message: error.message });
  }
});

router.get("/", CheckLogin, async function (req, res, next) {
  try {
    let currentUserId = new mongoose.Types.ObjectId(req.user._id);

    let rows = await messageModel.aggregate([
      {
        $match: {
          $or: [{ from: currentUserId }, { to: currentUserId }]
        }
      },
      {
        $addFields: {
          withUser: {
            $cond: [{ $eq: ["$from", currentUserId] }, "$to", "$from"]
          }
        }
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: "$withUser",
          lastMessage: { $first: "$$ROOT" }
        }
      },
      { $sort: { "lastMessage.createdAt": -1 } }
    ]);

    res.send(
      rows.map((r) => {
        return {
          userID: r._id,
          lastMessage: r.lastMessage
        };
      })
    );
  } catch (error) {
    res.status(500).send({ message: error.message });
  }
});

module.exports = router;
