import React from "react";
import PageTemplate from "../../components/PageTemplate";
import CourseForm from "../../forms/courses";

const AddCourse = () => {
  return (
    <PageTemplate preventAlertClose={true} title="Add Course">
      <CourseForm type="add" />
    </PageTemplate>
  );
};

export default AddCourse;
