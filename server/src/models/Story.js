import mongoose from "mongoose";
import { defaultStory } from "../../../frontend/src/data/siteData.js";

const storyId = "our-story";
const storyFields = "heading body image -_id";
const storyImageSchema = new mongoose.Schema({
  url: { type: String, required: true, maxlength: 2048 },
  publicId: { type: String, required: true, maxlength: 200 },
  alt: { type: String, default: "", maxlength: 250 },
}, { _id: false });
const storySchema = new mongoose.Schema({
  _id: String,
  heading: { type: String, trim: true, required: [true, "Enter a story heading."], maxlength: [120, "Use at most 120 characters for the heading."] },
  body: { type: String, trim: true, required: [true, "Enter your story."], maxlength: [4000, "Use at most 4,000 characters for the story."] },
  image: { type: storyImageSchema, default: null },
}, { versionKey: false });

const Story = mongoose.model("Story", storySchema);

export async function readStory() {
  return await Story.findById(storyId).select(storyFields).lean() ?? defaultStory;
}

export async function saveStory({ heading, body, image }) {
  const update = { $set: { heading, body } };
  if (image !== undefined) update.$set.image = image;
  return Story.findOneAndUpdate(
    { _id: storyId },
    update,
    { upsert: true, runValidators: true, returnDocument: "after" },
  ).select(storyFields).lean();
}
