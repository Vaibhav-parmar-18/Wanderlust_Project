const { response } = require("express");
const Listing = require("../models/listing.js");
const { CATEGORIES } = require("../utils/categories.js");
const mbxGeocoding = require('@mapbox/mapbox-sdk/services/geocoding');
const mapToken = process.env.MAP_TOKEN;
const geocodingClient = mbxGeocoding({ accessToken: mapToken });

const CATEGORY_KEYWORDS = {
  Trending: /beach|villa|luxury|resort|paradise|island|penthouse|oasis|retreat/i,
  Rooms: /room|loft|apartment|brownstone|cottage|studio|suite|house|bungalow/i,
  "Iconic Cities": /new york|tokyo|amsterdam|london|paris|miami|los angeles|boston|dubai|florence|city|downtown|urban/i,
  Mountains: /mountain|aspen|banff|alps|verbier|montana|new hampshire|lake tahoe|rockies|cabin|chalet|highlands|hills/i,
  Castles: /castle|fort|palace|royal|manor|estate/i,
  "Amazing Pools": /pool|infinity|oasis|villa|bungalow|maldives|bali|phuket|cancun|mykonos/i,
  Camping: /camp|tent|safari|serengeti|treehouse|forest|nature|lodge|outdoors/i,
  Farms: /farm|ranch|cotswolds|countryside|vineyard|tuscany|rural|barn/i,
  Arctic: /arctic|ski|snow|alps|verbier|aspen|chalet|winter|ice|glacier/i,
  Domes: /dome|igloo|bubble|geodesic|pod|yurt/i,
  Boats: /boat|yacht|ship|houseboat|canal|lake|island|ocean|maldives|greece|coast|beachfront/i,
};

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

module.exports.index = async (req, res) => {
  const searchQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const rawCategory = typeof req.query.category === "string" ? req.query.category.trim() : "";
  const matchedCategory = CATEGORIES.find(
    (c) => c.toLowerCase() === rawCategory.toLowerCase()
  );

  const filterConditions = [];

  if (searchQuery) {
    const safeRegex = new RegExp(escapeRegex(searchQuery), "i");
    filterConditions.push({
      $or: [
        { title: safeRegex },
        { location: safeRegex },
        { country: safeRegex },
        { description: safeRegex },
        { category: safeRegex },
      ],
    });
  }

  if (matchedCategory) {
    const fallbackRegex = CATEGORY_KEYWORDS[matchedCategory];
    filterConditions.push({
      $or: [
        { category: matchedCategory },
        {
          $and: [
            {
              $or: [
                { category: { $exists: false } },
                { category: null },
                { category: "" },
              ],
            },
            {
              $or: [
                { title: fallbackRegex },
                { description: fallbackRegex },
                { location: fallbackRegex },
                { country: fallbackRegex },
              ],
            },
          ],
        },
      ],
    });
  } else if (rawCategory && rawCategory.toLowerCase() !== "all") {
    filterConditions.push({ category: rawCategory });
  }

  const query = filterConditions.length > 0 ? { $and: filterConditions } : {};
  const allListings = await Listing.find(query);
  const activeCategory =
    matchedCategory || (rawCategory.toLowerCase() !== "all" ? rawCategory : "");

  res.render("listings/index.ejs", { allListings, searchQuery, activeCategory });
};

module.exports.renderNewForm = (req, res) => {
  res.render("listings/new.ejs", { categories: CATEGORIES });
};

module.exports.showListing = async (req, res) => {
  const { id } = req.params;
  const listing = await Listing.findById(id)
    .populate({
      path: "reviews",
      populate: { path: "author" },
    })
    .populate("owner");

  if (!listing) {
    req.flash("error", "Listing you requested for does not exist!");
    return res.redirect("/listings");
  }
  res.render("listings/show.ejs", { listing });
};

module.exports.createListing = async (req, res) => {
 let response = await geocodingClient.forwardGeocode({
  query: req.body.listing.location,
  limit: 1
  })
    .send();

  let url = req.file.path;
  let filename = req.file.filename;
  const listingData = { ...req.body.listing };
  if (!listingData.category) {
    delete listingData.category;
  }
  const newListing = new Listing(listingData);
  newListing.owner = req.user._id;
  newListing.image = { url, filename };

  newListing.geometry = response.body.features[0].geometry;

  let savedListing = await newListing.save();
  console.log(savedListing);
  req.flash("success", "New Listing Created!");
  res.redirect("/listings");
};

module.exports.renderEditForm = async (req, res) => {
  let { id } = req.params;
  const listing = await Listing.findById(id);
  if(!listing) {
    req.flash("error", "Listing you requested for does not exist!");
    return res.redirect("/listings");
  }
  let originalImageUrl = listing.image.url;
  originalImageUrl = originalImageUrl.replace("/upload", "/upload/w_250");
  res.render("listings/edit.ejs", { listing, originalImageUrl, categories: CATEGORIES });
};

module.exports.updateListing = async (req, res) => {
    let { id } = req.params;
    const updateData = { ...req.body.listing };
    let updateQuery = updateData;
    if (updateData.category === "") {
      delete updateData.category;
      updateQuery = { $set: updateData, $unset: { category: 1 } };
    }
    let listing = await Listing.findByIdAndUpdate(id, updateQuery);
    
    if(typeof req.file !== "undefined") {
      let url = req.file.path;
      let filename = req.file.filename;
      listing.image = { url, filename };
      await listing.save();
    }
    req.flash("success", "Listing Updated!");
    res.redirect(`/listings/${id}`);
  };

  module.exports.destroyListing = async (req, res) => {
    let { id } = req.params;
    let deletedListing = await Listing.findByIdAndDelete(id);
    console.log(deletedListing);
    req.flash("success", "Listing Deleted!");
    res.redirect("/listings");
  };

